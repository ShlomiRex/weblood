// PSX Night Haunt — Bevy 0.19.1 twin of examples/psx-night-haunt (weblood).
// Same assets (assets/psx/*.glb), same prop positions, same camera/light/fog/tone/bloom setup.
use bevy::camera::Exposure;
use bevy::core_pipeline::tonemapping::Tonemapping;
use bevy::light::CascadeShadowConfigBuilder;
use bevy::post_process::bloom::Bloom;
use bevy::prelude::*;

// (mesh, x, y, z, scale, yaw) — identical table to examples/psx-night-haunt/game.js PROPS
const PROPS: &[(&str, f32, f32, f32, f32, f32)] = &[
    ("prop_05_gravestone_round", -5.5, 0.0, -4.0, 1.1, 0.2),
    ("prop_05_gravestone_round", -3.4, 0.0, -6.2, 1.0, -0.3),
    ("prop_05_gravestone_round", 3.6, 0.0, -5.6, 1.2, 0.1),
    ("prop_05_gravestone_round", 5.9, 0.0, -2.4, 1.0, 0.5),
    ("prop_05_gravestone_round", -7.4, 0.0, 1.2, 1.15, -0.1),
    ("prop_05_gravestone_round", 2.2, 0.0, -7.8, 0.95, 0.25),
    ("prop_02_pumpkin_medium", -2.0, 0.0, 3.4, 0.9, 0.3),
    ("prop_02_pumpkin_medium", 4.2, 0.0, 2.6, 0.8, -0.6),
    ("prop_02_pumpkin_medium", 7.2, 0.0, -0.6, 0.85, 0.9),
    ("px_crate_wood", -6.6, 0.0, -2.2, 1.0, 0.35),
    ("px_crate_wood", -6.0, 0.0, -0.9, 0.8, -0.2),
    ("px_crate_wood", 8.4, 0.0, 3.6, 1.0, 0.1),
    ("px_crate_wood", 8.9, 0.0, 4.4, 0.75, 0.5),
    ("px_barrel", 5.4, 0.0, 5.6, 1.0, 0.0),
    ("px_barrel", 6.2, 0.0, 6.2, 1.0, 0.4),
    ("px_barrel", -8.2, 0.0, -4.8, 1.0, 0.0),
    ("px_chair_wood", 0.8, 0.0, -3.2, 1.0, 2.6),
    ("px_chair_wood", -0.8, 0.0, -3.0, 1.0, 0.5),
    ("prop_20_skull", 0.1, 0.02, -3.1, 1.2, 0.8),
    ("prop_08_candle", 0.0, 0.02, -2.9, 1.0, 0.0),
    ("prop_08_candle", 4.0, 0.02, 2.4, 1.0, 0.0),
    ("px_vhs_tape", -3.2, 0.02, 2.2, 1.0, 0.6),
    ("px_note_paper", 6.0, 0.02, 1.8, 1.1, 0.2),
];
const CANDLE_LIGHTS: [[f32; 3]; 4] = [[-6.2, 0.9, -3.6], [6.8, 0.9, -5.2], [0.4, 0.9, 7.4], [8.6, 0.9, 4.0]];

#[derive(Component)]
struct Spinner(f32);

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let max_frames: u32 = args.iter().position(|a| a == "--frames").and_then(|i| args.get(i + 1)).and_then(|s| s.parse().ok()).unwrap_or(0);
    App::new()
        .add_plugins(DefaultPlugins
            .set(AssetPlugin { file_path: format!("{}/../../assets", env!("CARGO_MANIFEST_DIR")), ..default() })
            .set(WindowPlugin {
                primary_window: Some(Window { title: "PSX Night Haunt — Bevy 0.19.1".into(), resolution: (1280, 720).into(), present_mode: bevy::window::PresentMode::AutoNoVsync, ..default() }),
                ..default()
            }))
        .insert_resource(GlobalAmbientLight { color: Color::srgb(0.22, 0.24, 0.34), brightness: 8.0, ..default() })
        .insert_resource(FrameLimit { max: max_frames, seen: 0, t0: None, last: None, cpu_t0: None, cpu_samples: Vec::new(), trace_at: 0 })
        .add_systems(Startup, setup)
        .add_systems(First, cpu_start)
        .add_systems(Update, (stats, animate_haunts, trace_haunts))
        .add_systems(Last, cpu_end)
        .run();
}

#[derive(Resource)]
struct FrameLimit { max: u32, seen: u32, t0: Option<std::time::Instant>, last: Option<std::time::Instant>, cpu_t0: Option<std::time::Instant>, cpu_samples: Vec<f64>, trace_at: u32 }

fn cpu_start(mut lim: ResMut<FrameLimit>) { lim.cpu_t0 = Some(std::time::Instant::now()); }
fn cpu_end(mut lim: ResMut<FrameLimit>) {
    if let Some(t0) = lim.cpu_t0.take() {
        // steady-state window: frames 300..420
        if lim.seen >= 300 && lim.seen < 420 { lim.cpu_samples.push(t0.elapsed().as_secs_f64() * 1000.0); }
        if lim.seen == 420 && lim.cpu_samples.len() >= 100 {
            let mut v = lim.cpu_samples.clone(); v.sort_by(|a, b| a.partial_cmp(b).unwrap());
            println!("BEVY_CPU {{\"frames\":{},\"cpu_median_ms\":{:.3},\"cpu_p95_ms\":{:.3}}}", v.len(), v[v.len()/2], v[(v.len() as f64 * 0.95) as usize]);
        }
    }
}

fn setup(mut commands: Commands, asset_server: Res<AssetServer>, mut meshes: ResMut<Assets<Mesh>>, mut materials: ResMut<Assets<StandardMaterial>>) {
    // camera: eye [0,5.6,9.7] target [0,1.35,1.5] — matches the weblood game camera
    commands.spawn((
        Camera3d::default(),
        Camera { clear_color: ClearColorConfig::Custom(Color::srgb(0.02, 0.025, 0.04)), ..default() },
        Projection::Perspective(PerspectiveProjection { fov: 55_f32.to_radians(), ..default() }),
        Transform::from_xyz(0.0, 5.6, 1.5 * 0.72 + 8.2).looking_at(Vec3::new(0.0, 1.35, 1.5), Vec3::Y),
        DistanceFog { color: Color::srgb(0.045, 0.055, 0.09), falloff: FogFalloff::Linear { start: 12.0, end: 26.0 }, ..default() },
        Tonemapping::TonyMcMapface,
        Exposure { ev100: 0.0 },
        Bloom::NATURAL,
    ));
    // moon directional light + shadows
    commands.spawn((
        DirectionalLight { color: Color::srgb(0.62, 0.72, 1.0), illuminance: 35.0, shadow_maps_enabled: true, ..default() },
        Transform::from_xyz(-9.0, 14.0, 6.0).looking_at(Vec3::ZERO, Vec3::Y),
        CascadeShadowConfigBuilder { first_cascade_far_bound: 8.0, maximum_distance: 40.0, ..default() }.build(),
    ));
    // 4 warm candle point lights
    for p in CANDLE_LIGHTS {
        commands.spawn((PointLight { color: Color::srgb(1.0, 0.55, 0.22), intensity: 1200.0, range: 8.5, shadow_maps_enabled: false, ..default() }, Transform::from_xyz(p[0], p[1], p[2])));
    }
    // ground
    commands.spawn((
        Mesh3d(meshes.add(Plane3d::default().mesh().size(44.0, 44.0))),
        MeshMaterial3d(materials.add(StandardMaterial { base_color: Color::srgb(0.10, 0.12, 0.09), perceptual_roughness: 0.95, metallic: 0.0, ..default() })),
        Transform::from_xyz(0.0, 0.0, 0.0),
    ));
    // props (glTF scenes, embedded textures)
    for (name, x, y, z, s, yaw) in PROPS {
        let scene: Handle<WorldAsset> = asset_server.load(format!("psx/{name}.glb#Scene0"));
        commands.spawn((WorldAssetRoot(scene), Transform::from_xyz(*x, *y, *z).with_rotation(Quat::from_rotation_y(*yaw)).with_scale(Vec3::splat(*s))));
    }
    // hero + rigged NPCs (Bevy renders all skinned characters + plays their animations)
    let hero: Handle<WorldAsset> = asset_server.load("psx/blocky_01_hero.glb#Scene0");
    commands.spawn((WorldAssetRoot(hero), Transform::from_xyz(0.0, 0.0, 1.5).with_scale(Vec3::splat(1.15))));
    // (mesh, x, y, z, scale, cx, cz, r, w, ph, chase) — identical to NPCS in examples/psx-night-haunt/game.js
    let npcs = [("static/blocky_09_zombie", -4.0, 0.0, 4.0, 1.0, -4.0, 4.0, 3.2, 0.55, 0.0, false), ("static/monster_03_ghost", 4.5, 0.0, -3.5, 1.0, 4.5, -3.5, 2.8, -0.7, 1.3, false), ("static/monster_10_skeleton", 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.5, true), ("static/blocky_05_wizard", 7.0, 0.0, 5.0, 1.0, 7.0, 5.0, 2.4, 0.45, 2.2, false), ("static/blocky_06_pirate", -7.0, 0.0, -1.0, 1.0, -7.0, -1.0, 2.0, -0.5, 3.1, false)];
    for (name, x, y, z, s, cx, cz, r, w, ph, chase) in npcs {
        let sc: Handle<WorldAsset> = asset_server.load(format!("psx/{name}.glb#Scene0"));
        commands.spawn((WorldAssetRoot(sc), Transform::from_xyz(x, y, z).with_scale(Vec3::splat(s)), Haunt { cx, cz, r, w, ph, y, chase }));
    }
}

#[derive(Component)]
struct Haunt { cx: f32, cz: f32, r: f32, w: f32, ph: f32, y: f32, chase: bool }

// Same deterministic motion as the weblood game (hero parked at [0, 0, 1.5] in the twin):
//   chase:  dx = hero.x - cx; dz = hero.z - cz; x = hero.x - dx*0.35; z = hero.z - dz*0.35
//   orbit:  a = t*w + ph; x = cx + cos(a)*r; z = cz + sin(a)*r; yaw = a + PI/2
fn animate_haunts(time: Res<Time>, mut q: Query<(&Haunt, &mut Transform)>) {
    let t = time.elapsed_secs();
    let (hx, hz) = (0.0_f32, 1.5_f32);
    for (h, mut tr) in &mut q {
        let (x, z, yaw) = if h.chase {
            let dx = hx - h.cx; let dz = hz - h.cz;
            (hx - dx * 0.35, hz - dz * 0.35, dz.atan2(dx))
        } else {
            let a = t * h.w + h.ph;
            (h.cx + a.cos() * h.r, h.cz + a.sin() * h.r, a + std::f32::consts::FRAC_PI_2)
        };
        tr.translation = Vec3::new(x, h.y, z);
        tr.rotation = Quat::from_rotation_y(yaw);
    }
}

fn trace_haunts(lim: Res<FrameLimit>, mut q: Query<(&Haunt, &Transform)>) {
    if lim.trace_at == 0 || lim.seen != lim.trace_at { return; }
    for (h, tr) in &mut q { println!("BEVY_HAUNT cx={} cz={} r={} w={} ph={} chase={} x={:.4} y={:.4} z={:.4}", h.cx, h.cz, h.r, h.w, h.ph, h.chase, tr.translation.x, tr.translation.y, tr.translation.z); }
}

fn stats(lim: Option<ResMut<FrameLimit>>, _t: Res<Time>) {
    let Some(mut lim) = lim else { return };
    let now = std::time::Instant::now();
    if lim.t0.is_none() { lim.t0 = Some(now); lim.last = Some(now); }
    lim.seen += 1;
    // skip warm-up (asset load / shader compile), then report steady-state average over 120 frames
    if lim.seen == 300 { lim.t0 = Some(now); lim.last = Some(now); }
    if lim.seen == 420 {
        let total = now.duration_since(lim.t0.unwrap()).as_secs_f64() * 1000.0;
        println!("BEVY_STATS {{\"frames\":120,\"avg_frame_ms\":{:.3},\"warmup_skipped\":300}}", total / 120.0);
        println!("BEVY_TRACE t={:.4}", _t.elapsed_secs());
        lim.trace_at = lim.seen + 1;
        if lim.max > 0 && lim.seen >= lim.max { std::process::exit(0); }
    }
    if lim.max > 0 && lim.seen >= lim.max { println!("BEVY_STATS {{\"frames\":{}}}", lim.seen); std::process::exit(0); }
    let _ = &mut lim.last;
}
