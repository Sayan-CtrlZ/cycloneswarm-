"""Automated verification tests covering PRD FR-1..FR-10, smooth dynamics, and success measures."""
from __future__ import annotations

import asyncio

from briefing import generate_briefing
from cyberwave_adapter import CyberwaveAdapter
from models import RunStatus
from simulator import CycloneSimulator


class _NoopAdapter(CyberwaveAdapter):
    def connect(self) -> bool:
        self.enabled = False
        return False

    def push_fleet_poses(self, active_drones, *, force_rest: bool = False) -> None:
        return None


def _run_to_completion_sync(sim: CycloneSimulator) -> float:
    """Drive the exact smooth simulator physics step_tick cleanly without wall-clock sleep."""
    sim.status = RunStatus.RUNNING
    for d in sim.drones:
        d.state = d.state.FLYING
        sim._drone_phase_t[d.id] = 0.0
        sim._scan_around(d)

    dt_sim = sim.TICK_DT * sim.speed
    for _ in range(60000):
        _, _, completed = sim.step_tick(dt_sim)
        if completed:
            return sim.elapsed_s
    raise AssertionError("Simulation did not complete within max ticks")


def main() -> None:
    # FR-1: Deterministic seed repeatability
    s1 = CycloneSimulator(_NoopAdapter())
    s1.reset_scenario(seed=777, drone_count=3, preset="synthetic", broadcast_now=False)
    s2 = CycloneSimulator(_NoopAdapter())
    s2.reset_scenario(seed=777, drone_count=3, preset="synthetic", broadcast_now=False)
    assert [(h.id, h.type, h.x, h.y, h.cause) for h in s1.scenario_map.hidden_issues] == [
        (h.id, h.type, h.x, h.y, h.cause) for h in s2.scenario_map.hidden_issues
    ], "Seed repeatability failed"
    assert 10 <= len(s1.scenario_map.hidden_issues) <= 14

    # Smooth rotor spin + altitude takeoff check
    s1.status = RunStatus.RUNNING
    for d in s1.drones:
        d.state = d.state.FLYING
    z_start = s1.drones[0].z
    for _ in range(30):
        s1.step_tick(s1.TICK_DT)
    assert s1.drones[0].z > z_start + 1.0, "Drone did not climb smoothly during takeoff"
    assert s1.drones[0].rotor_rpm > 2000, "Drone rotors did not spool up"
    assert s1.drones[0].rotor_angle > 5.0, "Drone rotor angle did not advance"

    # FR-2 & FR-3: 1 to 5 drones all cover 100% of land cells and detect all hidden issues once
    timings: dict[int, float] = {}
    for n in (1, 2, 3, 4, 5):
        sim = CycloneSimulator(_NoopAdapter())
        sim.reset_scenario(seed=42, drone_count=n, preset="cyberwave", speed=1.0, broadcast_now=False)
        elapsed = _run_to_completion_sync(sim)
        timings[n] = elapsed
        snap = sim.snapshot()
        assert snap.coverage_pct >= 99.5, f"Drone count {n} missed land cells: {snap.coverage_pct}%"
        assert snap.issue_count == len(sim.scenario_map.hidden_issues), (
            f"Drone count {n}: expected {len(sim.scenario_map.hidden_issues)} issues, got {snap.issue_count}"
        )
        assert len({i.id for i in snap.issues}) == snap.issue_count, "Duplicate issue detection"
        print(f"Fleet size {n}: elapsed={elapsed:.1f}s, coverage={snap.coverage_pct:.1f}%, issues={snap.issue_count}")

    speedup = timings[1] / timings[3]
    print(f"Speed-up (1 drone vs 3 drones): {timings[1]:.1f}s / {timings[3]:.1f}s = {speedup:.2f}x")
    assert speedup >= 2.3, f"Expected ~3x speed-up from 3 drones, got {speedup:.2f}x"

    # Briefing accuracy check in en, hi, or
    sim3 = CycloneSimulator(_NoopAdapter())
    sim3.reset_scenario(seed=42, drone_count=3, preset="cyberwave", broadcast_now=False)
    _run_to_completion_sync(sim3)
    snap3 = sim3.snapshot()
    for lang in ("en", "hi", "or"):
        brief = asyncio.run(generate_briefing(snap3, lang=lang))
        assert brief["simulated"] is True
        assert str(snap3.issue_count) in brief["text"]
        assert str(snap3.high_priority_count) in brief["text"]
        for hi in [i for i in snap3.issues if i.priority == 1]:
            assert hi.grid_ref in brief["text"], f"Missing grid ref {hi.grid_ref} in {lang} briefing"
        print(f"Briefing [{lang}] verified ({len(brief['text'])} chars)")

    print("ALL_BACKEND_TESTS_PASSED")


if __name__ == "__main__":
    main()
