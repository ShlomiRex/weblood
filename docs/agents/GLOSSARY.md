# Glossary

- **entity**: a 1-based f32 handle `(gen*cap + slot) + 1`; 0 means none. Slot reuse bumps gen.
- **component**: a generated f32 column (id at `wl.ecs.gen.COMP_<Name>`, stride = field count).
- **resource**: a singleton f32 record (Time, Input, GameState, ActiveCamera).
- **event**: double-buffered ring per event id (push in a system, `schedule.run` ages at frame end).
- **query**: generated slot iterator over entities that have all read/write/with components and none
  of the without ones (`q_<Name>_first/next/count` + `q_<Name>_col_<Comp>`).
- **system**: a function `(mut w, cap, mut r, mut ev, mut q, dt)` declared in `[[system]]` with a set,
  access sets, ordering edges and an `impl`.
- **schedule**: static order computed at codegen (sets First → FixedUpdate → Update → PostUpdate →
  Extract; edges; conflicts rejected). `wl.ecs.schedule.run` executes it.
- **commands / ApplyDeferred**: deferred structural edits (`OP_SPAWN/DESPAWN/ADD/REMOVE/SET`) applied at
  a barrier by `apply_deferred` / `wl.ecs.commands.apply`.
- **extract / RenderExtract**: flat packet built from ECS (`[mesh, material, pos, quat, scale]` records)
  that hosts read to draw — hosts never read ECS internals.
- **phase**: render passes consuming the extract (P2: shadow → opaque → transparent → overlay → post).
- **drawlist**: legacy kernel render command buffer (grid/instancing path, `wl_render`).
- **batch / overlay**: host instancing batch APIs / line-point overlays.
- **prefab**: named component bundle with default values (1-based through `wl_world_spawn_bundle`).
- **golden**: framebuffer hash pin (GL `0xd6939835f4fba2af`, native/WGSL `0x92cd3d0bb5ac71bd`).
- **paired+drain**: order-balanced 200-frame blocks, `gl.finish()`+1x1 readPixels drain, medians.
- **B0 / B1 / B2**: three.js conversion levels — B0 unmodified page via shim runtime; B1 ECS-native
  JS/TS scaffold; B2 Blood-native scaffold (see `convert-threejs.md`).
