FoodCourtMap is exported through the shared package and mounted by 03-web-app for the authoritative f4-dining venue. No mall geometry or identity changes are required.

layout.ts configures eighteen tables, five fictional restaurant counters and four interior search zones. Local wayfinding uses the existing buildNavGraph/findRoute functions. Every table/counter routes to its assigned zone. Virtual zone IDs never enter mall inventory or checkpoint APIs; reports retain f4-dining and add the selected interior location to their description.

Furniture consumes Antigravity's shared ModelAsset/catalog: tableRound, chairModern, kitchenCabinet, pottedPlant and benchCushion. These are locally hosted Kenney models; original CC0 licences are retained in ../../assets/licenses. Configurable custom GLB URLs and primitive/error fallbacks remain supported. No additional rendering engine or backend changes.

Frontend owns exit/history/Escape/floor controls. Keeping the underlying MallMap mounted preserves its camera while the interior is open. Native directories expose all tables, counters, cinema seats and zones to keyboard/touch users.
