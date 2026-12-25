// Simulator checks only: past the welcome pages from the second start on, so Home itself is timed.
setTimeout(() => {
  const auth = require("../../libs/auth.utils");
  void auth.setHasSeenAuth();
  void auth.setHasSeenOnboarding();
}, 6000);
