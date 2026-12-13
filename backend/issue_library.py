"""Controlled issue taxonomy and cause library (PRD Section 6 A2 & Section 11).

Numbers and causes always originate from this library; any LLM briefing layer
may only phrase sentences around these exact facts without inventing causes.
"""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class IssueSpec:
    type: str
    title: str
    priority: int  # 1 = HIGH, 2 = MEDIUM, 3 = LOW
    priority_label: str
    causes: tuple[str, ...]
    recommended_action: str


ISSUE_SPECS: dict[str, IssueSpec] = {
    "bridge_damaged": IssueSpec(
        type="bridge_damaged",
        title="Bridge damaged",
        priority=1,
        priority_label="HIGH",
        causes=(
            "flood water scouring the bridge base",
            "cyclone storm surge collapsed concrete span",
            "debris impact weakened bridge piers",
        ),
        recommended_action="Deploy structural engineers and boats; block vehicle crossing.",
    ),
    "power_line_down": IssueSpec(
        type="power_line_down",
        title="Power line down",
        priority=1,
        priority_label="HIGH",
        causes=(
            "pole snapped by strong winds",
            "uprooted tree pulled down overhead lines",
            "pole foundation undercut by flood current",
        ),
        recommended_action="Isolate feeder circuit and dispatch utility line crew.",
    ),
    "road_flooded": IssueSpec(
        type="road_flooded",
        title="Road flooded",
        priority=1,
        priority_label="HIGH",
        causes=(
            "tidal surge overtopped coastal highway",
            "river overflow submerging low-lying bend",
            "blocked culverts trapping storm water",
        ),
        recommended_action="Reroute relief trucks and stage high-clearance boats.",
    ),
    "embankment_breach": IssueSpec(
        type="embankment_breach",
        title="Embankment breach",
        priority=1,
        priority_label="HIGH",
        causes=(
            "river overflow after heavy rain",
            "storm surge eroded outer sea wall",
            "high-velocity runoff undercut coastal bund",
        ),
        recommended_action="Rush sandbagging team and evacuate adjacent low pockets.",
    ),
    "road_blocked": IssueSpec(
        type="road_blocked",
        title="Road blocked",
        priority=2,
        priority_label="MEDIUM",
        causes=(
            "fallen palm blocking highway lane",
            "uprooted banyan across village approach road",
            "wind-blown debris obstructing single-lane road",
        ),
        recommended_action="Send chainsaw and loader unit to reopen corridor.",
    ),
    "houses_damaged": IssueSpec(
        type="houses_damaged",
        title="Houses damaged",
        priority=2,
        priority_label="MEDIUM",
        causes=(
            "cyclone gusts tore off roof sheets",
            "standing flood water around village plinths",
            "falling tree struck coastal shelter roofs",
        ),
        recommended_action="Send medical, tarpaulin, and dry-ration kits to shelter.",
    ),
}
