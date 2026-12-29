from pydantic import BaseModel, Field


class MorningSettings(BaseModel):
    """When the message in the morning comes, on the clock of the instance (DEFAULT_TIMEZONE)."""

    hour: int = Field(ge=0, le=23)


class NotificationsRead(MorningSettings):
    # This device (the current login) receives the message
    this_device: bool
    # Devices of the account that receive it; none: nothing is sent
    devices: int


class SubscriptionKeys(BaseModel):
    p256dh: str = Field(min_length=80, max_length=100)
    auth: str = Field(min_length=16, max_length=50)


class PushSubscriptionWrite(BaseModel):
    """What PushSubscription.toJSON() gives in the browser, plus the interface language."""

    endpoint: str = Field(min_length=10, max_length=1000)
    keys: SubscriptionKeys
    locale: str | None = Field(default=None, max_length=5)


class PushSubscriptionDelete(BaseModel):
    endpoint: str = Field(min_length=10, max_length=1000)
