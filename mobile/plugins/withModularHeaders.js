/**
 * GoogleSignIn's AppCheckCore (Swift) depends on GoogleUtilities and
 * RecaptchaInterop, which don't define modules. Static-library builds then
 * fail pod install with "cannot yet be integrated as static libraries".
 * Declaring the two pods with modular headers is the documented fix.
 */
const { withDangerousMod } = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

const PODS = [
  "pod 'GoogleUtilities', :modular_headers => true",
  "pod 'RecaptchaInterop', :modular_headers => true",
];

module.exports = function withModularHeaders(config) {
  return withDangerousMod(config, [
    "ios",
    (cfg) => {
      const podfilePath = path.join(cfg.modRequest.platformProjectRoot, "Podfile");
      let contents = fs.readFileSync(podfilePath, "utf8");
      const missing = PODS.filter((p) => !contents.includes(p));
      if (missing.length > 0) {
        contents = contents.replace(
          /use_expo_modules!/,
          `use_expo_modules!\n  ${missing.join("\n  ")}`,
        );
        fs.writeFileSync(podfilePath, contents);
      }
      return cfg;
    },
  ]);
};
