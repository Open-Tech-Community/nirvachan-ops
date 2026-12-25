from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import Field

from app.schemas.base import CamelSchema


class CampaignConfigOut(CamelSchema):
    campaign_id: str
    campaign_name_en: str
    campaign_name_ne: str
    local_level_type: str
    local_level_name_en: str
    local_level_name_ne: str
    district_en: str
    district_ne: str
    party_name_optional: str
    election_date_ad: str
    results_date_ad: Optional[str] = None
    mayor_limit: int
    ward_limit: int
    two_factor_enforced: bool
    last_backup_at: Optional[str] = None
    posts_contested: List[str]


class CampaignConfigUpdate(CamelSchema):
    local_level_type: Optional[Literal["metropolitan", "sub_metropolitan", "municipality", "rural_municipality"]] = None
    local_level_name_en: Optional[str] = None
    local_level_name_ne: Optional[str] = None
    party_name_optional: Optional[str] = None
    mayor_limit: Optional[int] = Field(default=None, ge=1000)
    ward_limit: Optional[int] = Field(default=None, ge=1000)
    two_factor_enforced: Optional[bool] = None


class WardOut(CamelSchema):
    id: str
    number: int
    name_en: str
    name_ne: str
    coordinator_name: str
    margin_2022: int
    winner_2022_votes: int
    runner_up_2022_votes: int
    target_2084_votes: int
    registered_voters: int


class WardTargetUpdate(CamelSchema):
    target_2084_votes: int = Field(..., ge=0)


class ToleOut(CamelSchema):
    id: str
    ward_id: str
    name_en: str
    name_ne: str
    households_est: int
    met: int
    not_home: int
    do_not_visit: int
    rating: str
    rated_date: str
    rated_by: str
    turf_team_name: str
    team_size: int
    polygon: str
    cx: int
    cy: int
    geo_center: List[float]
    geo_polygon: List[Any]


class ToleCreate(CamelSchema):
    ward_id: str
    name_en: str = Field(..., min_length=1)
    name_ne: Optional[str] = None
    households_est: int = Field(default=150, ge=1)
    lng: Optional[float] = None
    lat: Optional[float] = None


class ToleRatingUpdate(CamelSchema):
    rating: Literal["contested", "strong", "weak"]


class ToleTurfUpdate(CamelSchema):
    turf_team_name: str = Field(..., min_length=1)
    team_size: int


class GeoJsonImportRequest(CamelSchema):
    geojson: Any
    replace_existing: bool = False


class PollingStationOut(CamelSchema):
    id: str
    code: str
    ward_id: str
    name_en: str
    name_ne: str
    registered_voters: int
    turnout_reported: int
    x: int
    y: int
    lng: float
    lat: float
    status: str
    agent_name: str
    agent_phone: str
    relief_agent_name: str
    agent_checked_in: bool
    muchulka_signed: bool
    counts: Dict[str, int]


class StationReportUpdate(CamelSchema):
    turnout_reported: int = Field(..., ge=0)
    status: Literal["normal", "attention", "incident"]
    counts: Optional[Dict[str, int]] = None


class StationTalliesUpdate(CamelSchema):
    counts: Dict[str, int]


class StationAgentUpdate(CamelSchema):
    agent_name: Optional[str] = None
    agent_phone: Optional[str] = None
    relief_agent_name: Optional[str] = None
    agent_checked_in: Optional[bool] = None
    muchulka_signed: Optional[bool] = None


class VoterOut(CamelSchema):
    id: str
    name_en: str
    name_ne: str
    voter_number: str
    ward_id: str
    polling_station_id: str


class VoterCsvImportRequest(CamelSchema):
    csv_text: str = Field(..., min_length=1)


class VisitCreate(CamelSchema):
    ward_id: str
    tole_id: str
    house_label: str = ""
    status: Literal["met", "not_home", "do_not_visit"]
    timestamp: Optional[str] = None
    custom_time: Optional[str] = None
    is_training: bool = False
    client_offline_id: Optional[str] = None


class VisitOut(CamelSchema):
    id: str
    ward_id: str
    tole_id: str
    house_label: str
    status: str
    volunteer_id: str
    volunteer_name: str
    timestamp: str
    is_training: bool
    synced: bool
    client_offline_id: Optional[str] = None


class RejectedVisitOut(VisitOut):
    rejection_reason: str


class OfflineSyncRequest(CamelSchema):
    queued_visits: List[VisitCreate] = Field(default_factory=list)


class IssueNoteOut(CamelSchema):
    id: str
    author: str
    time: str
    text: str


class IssueOut(CamelSchema):
    id: str
    ward_id: str
    tole_id: str
    topic_en: str
    topic_ne: str
    summary_en: str
    count_current: int
    count_prev: Optional[int] = None
    date: str
    status: str
    priority: str
    assigned_to: str
    escalated_agency: str
    manifesto_pledge: bool
    source: str
    notes: List[IssueNoteOut] = Field(default_factory=list)


class IssueCreate(CamelSchema):
    ward_id: str
    tole_id: str
    topic_en: str = Field(..., min_length=1)
    topic_ne: Optional[str] = None
    summary_en: str = Field(..., min_length=1)
    priority: Literal["normal", "urgent"] = "normal"


class IssueUpdate(CamelSchema):
    status: Optional[Literal["reported", "verified", "escalated", "resolved"]] = None
    priority: Optional[Literal["normal", "urgent"]] = None
    assigned_to: Optional[str] = None
    escalated_agency: Optional[str] = None
    manifesto_pledge: Optional[bool] = None


class IssueNoteCreate(CamelSchema):
    text: str = Field(..., min_length=1)


class FollowUpOut(CamelSchema):
    id: str
    name: str
    phone: str
    ward_id: str
    tole_id: str
    topic: str
    consent_given: bool
    consent_text_ne: str
    date: str
    status: str


class FollowUpCreate(CamelSchema):
    name: str = Field(..., min_length=1)
    phone: str = Field(..., min_length=1)
    ward_id: str
    tole_id: str
    topic: str = Field(..., min_length=1)
    consent_given: bool
    consent_text_ne: str = ""


class FollowUpUpdate(CamelSchema):
    status: Literal["open", "in_progress", "resolved"]


class TransactionOut(CamelSchema):
    id: str
    type: str
    category: str
    party: str
    method: str
    amount: int
    candidate_post: str
    receipt_id: str
    has_receipt: bool
    date: str


class TransactionCreate(CamelSchema):
    type: Literal["income", "expense"]
    category: str = Field(..., min_length=1)
    party: str = Field(..., min_length=1)
    method: Literal["bank", "cash"]
    amount: int = Field(..., gt=0)
    candidate_post: Literal["Mayor", "Deputy Mayor", "Ward Chair"]
    receipt_id: str = ""
    has_receipt: bool = True
    date: Optional[str] = None


class PaidAdOut(CamelSchema):
    id: str
    platform: str
    title: str
    candidate_post: str
    cost: int
    date: str
    disclosed: bool


class PaidAdCreate(CamelSchema):
    platform: str = Field(..., min_length=1)
    title: str = Field(..., min_length=1)
    candidate_post: Literal["Mayor", "Deputy Mayor", "Ward Chair"]
    cost: int = Field(..., gt=0)
    date: Optional[str] = None
    disclosed: bool = True


class EventOut(CamelSchema):
    id: str
    title_en: str
    title_ne: str
    ward_id: str
    tole_id: str
    date: str
    time: str
    headcount: int
    permission_status: str
    type: str


class EventCreate(CamelSchema):
    title_en: str = Field(..., min_length=1)
    title_ne: Optional[str] = None
    ward_id: str
    tole_id: str
    date: str
    time: str = "10:00"
    headcount: int = Field(default=50, ge=1)
    permission_status: str = "Notified"
    type: str = "Corner Meeting"


class VolunteerOut(CamelSchema):
    id: str
    name: str
    phone: str
    ward_id: str
    turf_name: str
    status: str
    device_pending_wipe: bool
    last_sync: str


class VolunteerCreate(CamelSchema):
    name: str = Field(..., min_length=1)
    phone: str = Field(..., min_length=1)
    ward_id: str
    turf_name: str = Field(..., min_length=1)


class NoticeOut(CamelSchema):
    id: str
    message: str
    channel: str
    recipients_count: int
    sent_at: str


class NoticeCreate(CamelSchema):
    message: str = Field(..., min_length=1)
    channel: str = "App + SMS"


class IncidentOut(CamelSchema):
    id: str
    station_id: str
    ward_id: str
    severity: str
    title: str
    reported_by: str
    status: str
    time: str


class IncidentCreate(CamelSchema):
    station_id: str
    ward_id: str
    severity: Literal["high", "medium", "low"]
    title: str = Field(..., min_length=1)


class IncidentUpdate(CamelSchema):
    status: Literal["open", "dispatched", "resolved"]


class DeviceWipeOut(CamelSchema):
    id: str
    kind: str
    target: str
    queued_at: str


class AuditLogOut(CamelSchema):
    id: str
    user: str
    action: str
    record: str
    time: str


class PublicIssueCreate(CamelSchema):
    tenant_id: Optional[str] = None
    ward_id: str
    tole_id: Optional[str] = None
    summary_en: str = Field(..., min_length=1)
    want_follow_up: bool = False
    resident_name: Optional[str] = None
    resident_phone: Optional[str] = None
    consent_given: bool = False
    consent_text_ne: Optional[str] = None


class PdfAuditRequest(CamelSchema):
    action: Literal["EXPORT_REPORT_PDF", "PRINT_REPORT_PDF"] = "EXPORT_REPORT_PDF"
    record: str = "Campaign report PDF"


class TenantCreate(CamelSchema):
    campaign_name: str = Field(..., min_length=1)
    customer_type: str = "Independent Candidate"
    local_level: str = Field(..., min_length=1)
    level_tier: Literal["metropolitan", "sub_metropolitan", "municipality", "rural_municipality"] = "municipality"
    province: str = "Bagmati"
    contact_name: str = Field(..., min_length=1)
    contact_email: str = Field(..., min_length=3)
    plan_id: str = "municipality"


class TenantUpdate(CamelSchema):
    campaign_name: Optional[str] = None
    contact_name: Optional[str] = None
    contact_email: Optional[str] = None
    plan_id: Optional[str] = None


class InvoiceCreate(CamelSchema):
    tenant_id: str
    plan_name: str
    period: str
    amount_npr: int = Field(..., gt=0)
    method: str = "ConnectIPS"


class InvoiceMarkPaid(CamelSchema):
    method: str = "ConnectIPS"


class PlanUpdate(CamelSchema):
    monthly_npr: Optional[int] = Field(default=None, ge=0)
    max_volunteers: Optional[int] = Field(default=None, ge=1)
    sms_included: Optional[int] = Field(default=None, ge=0)
