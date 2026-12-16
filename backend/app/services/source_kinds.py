"""The apps the overview knows and how it reads their day.

- pomale: GET /api/v1/today with each person's own key (scope read): their habits of today.
- kochma: GET /api/v1/groups/{group_id}/today with one key for the household (scope read):
  meals, shopping list, what runs out. Stable in kochma until 2.0.
- machma, fahrma: no data yet, a tile that opens the app.
"""

from dataclasses import dataclass
from typing import Literal

KeyHolder = Literal["person", "household"]


@dataclass(frozen=True)
class Kind:
    # Who enters the key: each person in their profile, or an admin for the household; None = no data
    key_holder: KeyHolder | None
    # The app needs the household's id (kochma's group)
    needs_group: bool = False

    @property
    def has_data(self) -> bool:
        return self.key_holder is not None


KINDS: dict[str, Kind] = {
    "pomale": Kind(key_holder="person"),
    "kochma": Kind(key_holder="household", needs_group=True),
    "machma": Kind(key_holder=None),
    "fahrma": Kind(key_holder=None),
}

KindLiteral = Literal["pomale", "kochma", "machma", "fahrma"]


def today_path(kind: str, group_id: int | None) -> str:
    if kind == "pomale":
        return "/api/v1/today"
    if kind == "kochma":
        return f"/api/v1/groups/{group_id}/today"
    raise ValueError(f"{kind} has no data")
