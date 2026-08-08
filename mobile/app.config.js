/**
 * Dynamic Expo config — extends app.json.
 *
 * The Mapbox plugin is registered here rather than app.json so nothing
 * secret ever needs to live in a committed file. The native SDK download
 * token comes from the RNMAPBOX_MAPS_DOWNLOAD_TOKEN env var (set in .env,
 * which Expo CLI loads before evaluating this config).
 */
module.exports = ({ config }) => ({
  ...config,
  plugins: [
    ...(config.plugins ?? []),
    "@rnmapbox/maps",
    "./plugins/withModularHeaders.js",
    "./plugins/withSpacesSafeSentryScript.js",
  ],
});
