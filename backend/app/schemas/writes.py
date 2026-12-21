"""What the browser may change in the apps (write_service.py)."""

from datetime import date
from typing import Self

from pydantic import BaseModel, Field, field_validator, model_validator


class HabitWrite(BaseModel):
    # The day the page showed (HabitsToday.date), so a tick just after midnight lands where it was meant
    date: date
    done: bool | None = None
    # For a habit with an amount, instead of done
    value: int | None = Field(default=None, ge=0, le=1_000_000)

    @model_validator(mode="after")
    def one_of(self) -> Self:
        if (self.done is None) == (self.value is None):
            raise ValueError("Send either done or value")
        return self


class ChoreWrite(BaseModel):
    # The date the page showed (ChoreItem.due_on)
    due_on: date
    done: bool
    # Whom it counts for; left out: whose turn it is
    done_by: int | None = Field(default=None, ge=1)


class BoughtWrite(BaseModel):
    checked: bool


class ShoppingAdd(BaseModel):
    text: str = Field(min_length=1, max_length=300)
    # Chosen by the browser for this one line
    once: str = Field(pattern=r"^[A-Za-z0-9_-]{8,64}$")

    @field_validator("text")
    @classmethod
    def strip_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Empty")
        return value
