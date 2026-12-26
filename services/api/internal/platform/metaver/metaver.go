// Package metaver is the one version of Meta's API every call uses (channels, the platform's
// number, ad events), so no part is left behind on a version Meta stops.
package metaver

// Version: v26.0 of 2026-07-29. Ads calls live about a year, so look again by mid 2027:
// https://developers.facebook.com/docs/graph-api/changelog/versions
const Version = "v26.0"

// Graph is the address of Meta's API.
const Graph = "https://graph.facebook.com/" + Version
