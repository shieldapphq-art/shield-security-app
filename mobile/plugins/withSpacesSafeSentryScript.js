/**
 * @sentry/react-native's Expo plugin rewrites the "Bundle React Native code
 * and images" phase as:
 *
 *   /bin/sh `"$NODE_BINARY" --print "...sentry-xcode.sh"` `...react-native-xcode.sh"`
 *
 * The backtick substitutions expand to node_modules paths, and because this
 * project lives under ".../security app/" (with a space), the unquoted
 * expansion word-splits and the build dies with
 * "/bin/sh: /Users/<user>/security: No such file or directory".
 *
 * This plugin re-quotes those substitutions ( `cmd` -> "$(cmd)" ). It must be
 * registered AFTER @sentry/react-native in the plugin list.
 */
const { withXcodeProject } = require("expo/config-plugins");

module.exports = function withSpacesSafeSentryScript(config) {
  return withXcodeProject(config, (cfg) => {
    const phases =
      cfg.modResults.hash.project.objects.PBXShellScriptBuildPhase ?? {};
    for (const phase of Object.values(phases)) {
      if (!phase || typeof phase !== "object" || !phase.shellScript) continue;
      if (!phase.shellScript.includes("NODE_BINARY")) continue;
      // Covers both `"$NODE_BINARY" --print ...` (bundle phase) and
      // `${NODE_BINARY:-node} --print ...` (debug symbols phase).
      phase.shellScript = phase.shellScript.replace(
        /`([^`]*NODE_BINARY[^`]*)`/g,
        '\\"$($1)\\"',
      );
    }
    return cfg;
  });
};
