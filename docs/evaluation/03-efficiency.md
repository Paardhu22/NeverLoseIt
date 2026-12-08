# Efficiency

What work is reused on layout changes, camera movement and repeated model placements?

ModelAsset uses useGLTF, shares source geometry, caches the pivot per asset and disposes cloned tint materials on cleanup. CameraRig reports detail changes based on camera distance. App memoizes buildNavGraph by layout identity and nearby results by selection. See [01-mall-3d/src/assets/ModelAsset.tsx](../../01-mall-3d/src/assets/ModelAsset.tsx), [01-mall-3d/src/scene/CameraRig.tsx](../../01-mall-3d/src/scene/CameraRig.tsx) and [03-web-app/src/App.tsx](../../03-web-app/src/App.tsx).

There are 53 source GLBs totalling 1,211,696 bytes. Thirteen market models share one checked-in palette. Vite copies the 37,255-byte palette to their expected relative path. MallCanvas loads on WebGL-capable devices. Cinema, food court and layout studio have separate chunks. ModelAsset uses the existing GLTF cache and selective LOD mounting, with no whole-catalog preload on scene mount. [3D entry](../../01-mall-3d/src/MallMap.tsx) · [Lazy imports](../../03-web-app/src/App.tsx) · [Palette build output](../../03-web-app/vite.config.ts)

The previous combined main chunk measured 416.52 kB gzip. The updated demo's initial entry and app shell total 117.48 kB gzip before deferred scene code. WebGL loads a shared 243.01 kB gzip OrbitControls chunk plus scene and model chunks. An SVG-only visit bypasses those chunks. [Build outputs and software-WebGL sample](verification-results.md)

The API meters requests and Gemini calls server-side. The Gemini adapter bounds request time and retries and can use a configured fallback model. These controls were inspected in source. [API limits](../../02-recovery-logic/server/limits.ts) · [Gemini adapter](../../02-recovery-logic/server/gemini.ts)
