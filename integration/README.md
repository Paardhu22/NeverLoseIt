# Shared Lexus Mall integration fixtures

Add this `integration/` directory to the root of the existing project. No workspace source files have been changed, so this can be merged without overwriting parallel agent work. Treat the fixture as the shared starting layout, not a surveyed real mall.

- `lexus-mall.json`: conforms to existing `Mall` type; 4 floors, 15 + 15 + 15 + 3 stores/venues, 3 checkpoints per floor, lift and escalator connectors. Existing `rare-rabbit`, `f2-cp1` and other seeded checkpoint IDs are preserved.
- `lexus-navigation.json`: graph of walkable segments, bidirectional links, entity-to-node mapping (store entrances rather than store centres), and connector costs. Costs for vertical links are simulated equivalent metres, not real time.
- `demo-route.json`: conforms to existing `MallRoute` type, Rare Rabbit (f3) to f2-cp1, via the lift. Use to test animation independently of the routing implementation.
- `generate-fixtures.py`: deterministic generator and geometry/connectivity checks; Python standard library only. Run `python3 integration/generate-fixtures.py` from the root to regenerate all three files.

Coordinates: floor-local metres; X right, Z down; [0,width] × [0,depth]; Y reserved for vertical rendering. The layout is data-driven, and the actual 3D renderer and editor remain Antigravity's responsibility. Floor 4 is the cinema/entertainment floor; detailed cinema seating is not part of this fixture.

## Integration now

Antigravity: consume the mall JSON with the existing `MallMap` props. Use store footprints, checkpoint positions and connector positions directly. Use the sample route to implement floor-local route animation. Do not animate through store interiors.

Claude Code: use `entityNodes` to resolve selected stores/checkpoints, consume graph edges as bidirectional and generate existing `MallRoute` segments. Retain the existing seed item IDs and inventory APIs. Do not interpret a checkpoint assignment as proof an item has been found.

Codex: load the mall JSON instead of the incomplete scaffold `demoMall` (import `../../integration/lexus-mall.json` from `03-web-app/src` and enable `resolveJsonModule` if needed). Keep selected report origin separate from currently viewed floor and selected checkpoint. Use the sample route until Claude's router is integrated. Do not overwrite the other agents' code.

Validated: non-overlapping store footprints, sampled walking edges clear of store interiors, all graph nodes connected, sample cross-floor route exists. Browser rendering and npm build have not been run; this patch contains fixtures only.
