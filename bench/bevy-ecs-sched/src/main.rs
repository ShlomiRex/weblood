// Matched-workload ECS benchmark: Bevy 0.19.1 (bevy_ecs only) vs weblood kernel schedule (state 0 = 3 systems).
// Workload: N entities with Position(x,z) + Velocity(x,z); per step:
//   time_tick: elapsed += dt, frame += 1
//   drag:      vx *= 1 - 0.5*dt, vz *= 1 - 0.5*dt
//   move:      x += vx*dt, z += vz*dt
// Same math as kernel/ecs/systems.blood {time_tick, drag_velocity, move_posvel}.
use bevy_ecs::prelude::*;
use std::time::Instant;

#[derive(Component, Clone, Copy)]
struct Position { x: f32, z: f32 }
#[derive(Component, Clone, Copy)]
struct Velocity { x: f32, z: f32 }
#[derive(Resource)]
struct Time { dt: f32, elapsed: f32, frame: f32 }

fn time_tick(mut t: ResMut<Time>) { t.elapsed += t.dt; t.frame += 1.0; }
fn drag_velocity(t: Res<Time>, mut q: Query<&mut Velocity>) {
    let k = 1.0 - 0.5 * t.dt;
    for mut v in &mut q { v.x = v.x * k; v.z = v.z * k; }
}
fn move_posvel(t: Res<Time>, mut q: Query<(&Velocity, &mut Position)>) {
    for (v, mut p) in &mut q { p.x += v.x * t.dt; p.z += v.z * t.dt; }
}

fn median(mut a: Vec<f64>) -> f64 { a.sort_by(|x, y| x.partial_cmp(y).unwrap()); let n = a.len(); if n % 2 == 1 { a[n / 2] } else { (a[n / 2 - 1] + a[n / 2]) / 2.0 } }
fn p95(mut a: Vec<f64>) -> f64 { a.sort_by(|x, y| x.partial_cmp(y).unwrap()); let i = ((a.len() as f64) * 0.95).ceil() as usize - 1; a[i.min(a.len() - 1)] }

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let n: usize = args.get(1).map(|s| s.parse().unwrap()).unwrap_or(10_000);
    let iters: usize = args.get(2).map(|s| s.parse().unwrap()).unwrap_or(60);
    let mut world = World::new();
    world.insert_resource(Time { dt: 1.0 / 60.0, elapsed: 0.0, frame: 0.0 });
    for i in 0..n {
        world.spawn((Position { x: (i % 100) as f32 * 0.1, z: (i / 100) as f32 * 0.1 }, Velocity { x: 2.0, z: -1.0 }));
    }
    let mut schedule = Schedule::default();
    schedule.add_systems((time_tick, drag_velocity, move_posvel).chain());
    for _ in 0..10 { schedule.run(&mut world); }              // warmup
    let mut samples = Vec::with_capacity(iters);
    for _ in 0..iters {
        let t0 = Instant::now();
        schedule.run(&mut world);
        samples.push(t0.elapsed().as_secs_f64() * 1000.0);
    }
    // sanity: positions actually advanced
    let mut q = world.query::<&Position>();
    let first = q.iter(&world).next().unwrap();
    println!("{{\"engine\":\"bevy_ecs\",\"version\":\"0.19.1\",\"scenario\":\"ecs_schedule_3sys\",\"entities\":{},\"iters\":{},\"median_ms\":{:.4},\"p95_ms\":{:.4},\"first_x\":{:.4}}}",
        n, iters, median(samples.clone()), p95(samples), first.x);
}
