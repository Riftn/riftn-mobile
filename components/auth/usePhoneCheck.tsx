import React, { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";

const CHECK = "https://riftn.com/phone-check.html";
const STORAGE = "riftn.phone.installation";
export type PhoneProof = { deviceId: string; turnstileToken: string };

export function usePhoneCheck() {
  const [siteKey, setSiteKey] = useState("");
  const pending = useRef<((value: PhoneProof | null) => void) | null>(null);
  const installation = useRef("");
  const finish = useCallback((token: string) => {
    const done = pending.current;
    pending.current = null;
    setSiteKey("");
    done?.(token ? { deviceId: installation.current, turnstileToken: token } : null);
  }, []);
  useEffect(() => () => {
    pending.current?.(null);
    pending.current = null;
  }, []);

  const check = useCallback(async () => {
    if (pending.current) return null;
    return new Promise<PhoneProof | null>(resolve => {
      const timer = setTimeout(() => finish(""), 90000);
      const done = (value: PhoneProof | null) => { clearTimeout(timer); resolve(value); };
      pending.current = done;
      void (async () => {
        const { supabase } = await import("../../services/supabase");
        const { data, error } = await supabase.functions.invoke("request-phone-otp", {
          body: { action: "challenge" },
        });
        if (error || !/^[\w-]{10,100}$/.test(data?.siteKey ?? "")) throw new Error();
        const { default: AsyncStorage } = await import("@react-native-async-storage/async-storage");
        const device = await AsyncStorage.getItem(STORAGE) || (await import("expo-crypto")).randomUUID();
        await AsyncStorage.setItem(STORAGE, device);
        if (pending.current !== done) return;
        installation.current = device;
        setSiteKey(data.siteKey);
      })().catch(() => { if (pending.current === done) finish(""); });
    });
  }, [finish]);

  if (!siteKey) return { check, widget: null };
  // Only load the native browser after a phone challenge has been issued.
  const { WebView } = require("react-native-webview") as typeof import("react-native-webview");
  const widget = (
    <View style={{ width: "100%", height: 86, marginVertical: 8 }}>
      <WebView
        source={{ uri: CHECK + "#" + siteKey }}
        style={{ backgroundColor: "transparent" }}
        incognito
        scrollEnabled={false}
        onShouldStartLoadWithRequest={event => event.url.split("#")[0] === CHECK ||
          event.url.startsWith("https://challenges.cloudflare.com/")}
        onError={() => finish("")}
        onHttpError={() => finish("")}
        onMessage={({ nativeEvent }) => {
          if (nativeEvent.url.split("#")[0] !== CHECK) return;
          try {
            const message = JSON.parse(nativeEvent.data);
            if (message?.type === "riftn-phone-check" && typeof message.token === "string") {
              finish(message.token);
            }
          } catch { finish(""); }
        }}
      />
    </View>
  );
  return { check, widget };
}
