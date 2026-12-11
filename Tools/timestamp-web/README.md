# Timestamp Web (APK v1.7.2 parity)
Source: https://github.com/surakiatforwork-art/Timestamp_Cam/tree/844eab1b4fdcbc1b01b85a422b12fed4f8411053
Branch: feature/cvs-web-parity (web-only, not Android main or iOS)
Build: npm ci; npm run build. Copy dist/assets, dist/fonts and favicon files into Tools/timestamp-web; copy dist/index.html into Tools/Timestamp.html and prefix relative assets/ and favicon paths with timestamp-web/.
Existing PT_TS_DB_V1 data is copied once into timestamp-photos, with original blobs and timestamps retained. The old database remains an untouched recovery copy. Migration is local to each origin and device.
Android-only features are hidden/disabled. Browser camera, local storage, browser downloads, Leaflet fallback and local ArialMT font selection are supported where APIs permit.
Tests: 28 APK-derived Playwright regression cases; 48 built-path groups across both CVS projects and three viewports. Physical iPhone camera, font and haptics not verified.
Permission fix: foreground GPS requests permission on startup in GPS mode, retries without opening the map, and respects denied/manual/off states. Browser camera uses getUserMedia. Tested 14 mocked browser permission scenarios across desktop and mobile. Previous hashed assets retained for open sessions.

Aspect ratio picker (standard/custom), adaptive rem/vmin/dvh layout, iOS share with Save Image/long-press fallback. Original photo records are unchanged; no automatic Photos save confirmation. 23 checks in Chromium including iPhone UA simulation. Real Safari not yet verified.

Adaptive preset frame: web header and bottom controls share remaining height; cover uses the exact capture frame and contain preserves a 3:4 source. 2 mobile Chromium capture tests and 56 built Chromium/WebKit layout checks passed. Physical iPhone still unverified.

Unified image-space overlay: shared camera frame/output coordinates, normalized text bounds, canonical font measurement, explicit left anchors. 5 mobile regression tests and 48 Chromium/WebKit geometry, pixel bounds and PNG dimension cases passed. Windows WebKit camera simulation unavailable; tested its renderer and export independently. Real iPhone/iPad camera and import workflow remain unverified.
