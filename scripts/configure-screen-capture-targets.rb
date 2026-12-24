require 'xcodeproj'

# Keep extension sources and embedding in the same reviewed configuration as the module.
def configure_screen_capture_targets(ios_directory)
  project_path = File.join(ios_directory, 'DeHub.xcodeproj')
  project = Xcodeproj::Project.open(project_path)
  app = project.targets.find { |target| target.name == 'DeHub' }
  raise 'DeHub application target missing' unless app
  source_group = project.main_group['Screen Capture'] || project.main_group.new_group('Screen Capture')
  embed = app.copy_files_build_phases.find { |phase| phase.name == 'Embed Screen Capture' } || app.new_copy_files_build_phase('Embed Screen Capture')
  embed.dst_subfolder_spec = '13'
  definitions = [
    ['DeHubCaptureSetup', 'io.dehub.mobile.screen-capture-setup', 'BroadcastSetup', ['CaptureLedger.swift', 'BroadcastSetup/CaptureSetupViewController.swift']],
    ['DeHubCaptureUpload', 'io.dehub.mobile.screen-capture-upload', 'BroadcastUpload', ['CaptureLedger.swift', 'Shared/CaptureGeometry.swift', 'Shared/CaptureMovieWriter.swift', 'BroadcastUpload/CaptureSampleHandler.swift', 'BroadcastUpload/LiveShareUploader.swift', 'BroadcastUpload/CallScreenShare.swift', 'BroadcastUpload/LiveBroadcastSession.swift', 'LivePublish/Amf0.swift', 'LivePublish/RtmpPublisher.swift', 'LivePublish/LiveVideoEncoder.swift', 'LivePublish/LiveFrameRenderer.swift', 'LivePublish/LiveSoundLevels.swift', 'LivePublish/LiveAudioPipeline.swift', 'LivePublish/LiveScreenPublisher.swift']],
    ['DeHubPhotoShare', 'io.dehub.mobile.photo-share', 'PhotoShare', ['SharedInbox.swift', 'PhotoShare/PhotoShareViewController.swift'], 'media-bridge']
  ]
  # The share menu extension needs the recording App Group on its App ID, which
  # only the developer portal can assign. Store builds leave it out until then.
  definitions.reject! { |definition| definition[0] == 'DeHubPhotoShare' } if ENV['RIFTN_PHOTO_SHARE'] == 'off'
  definitions.each do |name, identifier, folder, sources, mod|
    module_path = "../modules/#{mod || 'screen-capture'}/ios"

    target = project.targets.find { |item| item.name == name } || project.new_target(:app_extension, name, :ios, '15.1')
    target.build_configurations.each do |configuration|
      app_configuration = app.build_configurations.find { |item| item.name == configuration.name }
      raise "Missing application configuration #{configuration.name}" unless app_configuration
      info = Xcodeproj::Plist.read_from_path(File.join(ios_directory, app_configuration.build_settings.fetch('INFOPLIST_FILE')))
      settings = configuration.build_settings
      settings['PRODUCT_BUNDLE_IDENTIFIER'] = identifier
      settings['PRODUCT_NAME'] = name
      settings['SWIFT_VERSION'] = '5.0'
      settings['IPHONEOS_DEPLOYMENT_TARGET'] = '15.1'
      settings['TARGETED_DEVICE_FAMILY'] = '1,2'
      # The share menu extension opens the app when it has saved what was shared.
      settings['APPLICATION_EXTENSION_API_ONLY'] = name == 'DeHubPhotoShare' ? 'NO' : 'YES'
      settings['SKIP_INSTALL'] = 'YES'
      settings['CODE_SIGN_STYLE'] = 'Automatic'
      settings['DEVELOPMENT_TEAM'] = app_configuration&.build_settings&.fetch('DEVELOPMENT_TEAM', nil)
      build = info.fetch('CFBundleVersion')
      version = info.fetch('CFBundleShortVersionString')
      settings['CURRENT_PROJECT_VERSION'] = build == '$(CURRENT_PROJECT_VERSION)' ? app_configuration.build_settings.fetch('CURRENT_PROJECT_VERSION') : build
      settings['MARKETING_VERSION'] = version == '$(MARKETING_VERSION)' ? app_configuration.build_settings.fetch('MARKETING_VERSION') : version
      settings['INFOPLIST_FILE'] = "#{module_path}/#{folder}/Info.plist"
      settings['CODE_SIGN_ENTITLEMENTS'] = '../modules/screen-capture/ios/Capture.entitlements'
      if name == 'DeHubCaptureUpload'
        # The call SDK's broadcast library, embedded once in the app and only
        # linked here. Weak, so a build without the pod still runs.
        library = '$(SRCROOT)/Pods/AgoraRtcEngine_Special_iOS/AgoraReplayKitExtension.xcframework'
        settings['FRAMEWORK_SEARCH_PATHS[sdk=iphoneos*]'] = ['$(inherited)', "#{library}/ios-arm64_armv7"]
        settings['FRAMEWORK_SEARCH_PATHS[sdk=iphonesimulator*]'] = ['$(inherited)', "#{library}/ios-arm64_x86_64-simulator"]
        settings['OTHER_LDFLAGS'] = ['$(inherited)', '-weak_framework', 'AgoraReplayKitExtension']
      end
      settings['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks']
    end
    sources.each do |source|
      path = "#{module_path}/#{source}"
      reference = source_group.files.find { |file| file.path == path } || source_group.new_file(path, :project)
      target.source_build_phase.add_file_reference(reference, true)
    end
    # Each extension ships its own privacy manifest (it reads the uptime clock
    # to time a recording), or App Store Connect flags the build.
    unless mod
      privacy_path = '../modules/screen-capture/ios/Shared/PrivacyInfo.xcprivacy'
      privacy = source_group.files.find { |file| file.path == privacy_path } || source_group.new_file(privacy_path, :project)
      target.resources_build_phase.add_file_reference(privacy, true)
    end
    unless app.dependencies.any? { |dependency| dependency.target == target }
      app.add_dependency(target)
    end
    copy = embed.files.find { |file| file.file_ref == target.product_reference } || embed.add_file_reference(target.product_reference, true)
    copy.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
  end
  project.save
end

configure_screen_capture_targets(File.expand_path('../ios', __dir__)) if $PROGRAM_NAME == __FILE__
