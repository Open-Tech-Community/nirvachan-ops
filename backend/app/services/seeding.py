from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any, Dict, Optional

import pyotp
from sqlalchemy.orm import Session

from app.models import (
    AuditLog,
    DeviceWipe,
    Event,
    FollowUp,
    Issue,
    IssueNote,
    Notice,
    PaidAd,
    PlatformInvoice,
    PlatformPlan,
    PollingIncident,
    PollingStation,
    Tenant,
    Tole,
    Transaction,
    User,
    Visit,
    Volunteer,
    VolunteerShift,
    Ward,
)
from app.models.campaign import Voter
from app.security import encrypt_totp_secret, hash_password

CONSENT_TEXT_NE = (
    "म मेरो वडा/टोलको नागरिक समस्याबारे फलो-अप गर्नका लागि मात्र मेरो नाम र फोन नम्बर प्रयोग गर्न मञ्जुरी दिन्छु। "
    "निर्वाचन नतिजा घोषणा भएको ३० दिनपछि यो विवरण हटाइनेछ।"
)

DEFAULT_CANDIDATE_PROFILE: Dict[str, Any] = {
    "candidateNameEn": "Dr. Rameshwar Maharjan",
    "candidateNameNe": "डा. रामेश्वर महर्जन",
    "deputyNameEn": "Sunita Bajracharya",
    "deputyNameNe": "सुनिता बज्राचार्य",
    "officeEn": "Mayoral Slate · Kirtipur Municipality",
    "officeNe": "प्रमुख / उपप्रमुख प्यानल · कीर्तिपुर नगरपालिका",
    "taglineEn": "Clean Water, Safe Heritage Walkways & Transparent Ward Budgets",
    "taglineNe": "स्वच्छ खानेपानी, सुरक्षित सम्पदा मार्ग र पारदर्शी वडा बजेट",
    "bioEn": (
        "A municipal civil engineer and longtime Nagaon resident running with an "
        "independent slate of Ward Chairs and Members across Kirtipur’s wards."
    ),
    "bioNe": (
        "नगाउँ निवासी सिभिल इन्जिनियर तथा कीर्तिपुरका विभिन्न वडाका स्वतन्त्र वडाध्यक्ष र "
        "सदस्यहरूको साझा नागरिक प्यानल।"
    ),
    "manifestoPillars": [
        {
            "id": "P1",
            "titleEn": "24/7 Equitable Drinking Water",
            "titleNe": "समान र नियमित खानेपानी आपूर्ति",
            "descEn": (
                "Repair stone spouts (Hiti), meter ward reservoirs transparently, "
                "and publish daily ward distribution timings."
            ),
            "descNe": "परम्परागत हिटी र ढुङ्गेधाराको संरक्षण तथा ट्याङ्की वितरण तालिका सार्वजनिक गर्ने।",
        },
        {
            "id": "P2",
            "titleEn": "Monsoon-Safe Drains & Solar Lanes",
            "titleNe": "वर्षात सुरक्षित ढल र सौर्य बत्ती",
            "descEn": (
                "Clear choked storm drains in Panga & Devdhoka before Ashadh "
                "and restore non-working solar streetlights."
            ),
            "descNe": "असार अघि नै पाँगा र देवढोकाको ढल सफाइ तथा बिग्रिएका सौर्य बत्ती मर्मत गर्ने।",
        },
        {
            "id": "P3",
            "titleEn": "Segregated Waste & Composting",
            "titleNe": "कुहिने/नकुहिने फोहोर वर्गीकरण",
            "descEn": (
                "Twice-weekly ward pickup schedule and ward-level organic "
                "composting rebates for households."
            ),
            "descNe": "हप्तामा दुई पटक नियमित फोहोर संकलन र घरमै कम्पोस्ट मल बनाउनेलाई प्रोत्साहन।",
        },
        {
            "id": "P4",
            "titleEn": "Open Receipts & Public Audits",
            "titleNe": "सार्वजनिक खर्च र सामाजिक परीक्षण",
            "descEn": (
                "Publish all campaign ad disclosures, ward budgets, and local "
                "health post medicine stock online."
            ),
            "descNe": "अभियान खर्च, वडा बजेट र स्वास्थ्य चौकीको औषधि मौज्दात अनलाइन सार्वजनिक गर्ने।",
        },
    ],
    "slateMembers": [
        {
            "ward": "Mayor",
            "nameEn": "Dr. Rameshwar Maharjan",
            "nameNe": "डा. रामेश्वर महर्जन",
            "roleEn": "Mayor Candidate",
            "roleNe": "प्रमुख उम्मेदवार",
        },
        {
            "ward": "Deputy Mayor",
            "nameEn": "Sunita Bajracharya",
            "nameNe": "सुनिता बज्राचार्य",
            "roleEn": "Deputy Mayor Candidate",
            "roleNe": "उपप्रमुख उम्मेदवार",
        },
        {
            "ward": "Ward 1",
            "nameEn": "Suman Maharjan",
            "nameNe": "सुमन महर्जन",
            "roleEn": "Ward Chair Slate",
            "roleNe": "वडाध्यक्ष उम्मेदवार",
        },
        {
            "ward": "Ward 3",
            "nameEn": "Binita Shrestha",
            "nameNe": "बिनिता श्रेष्ठ",
            "roleEn": "Ward Chair Slate",
            "roleNe": "वडाध्यक्ष उम्मेदवार",
        },
        {
            "ward": "Ward 5",
            "nameEn": "Nabin Dangol",
            "nameNe": "नविन डंगोल",
            "roleEn": "Ward Chair Slate",
            "roleNe": "वडाध्यक्ष उम्मेदवार",
        },
    ],
}


def ensure_default_plans(db: Session) -> None:
    plans = [
        PlatformPlan(
            id="dry_run",
            name_en="Dry-Run & Ward Starter",
            name_ne="अभ्यास र वडा योजना",
            monthly_npr=4500,
            max_volunteers=35,
            sms_included=1000,
            features=["1 Ward or Dry-Run Sandbox", "Offline Field App", "Consent & Erasure Tools"],
        ),
        PlatformPlan(
            id="municipality",
            name_en="Municipality Full Slate",
            name_ne="नगरपालिका पूर्ण योजना",
            monthly_npr=14500,
            max_volunteers=200,
            sms_included=5000,
            features=[
                "Up to 15 Wards",
                "Voter Roll Offline Index",
                "Finance & Paid Ads Export",
                "Polling Day Desk",
            ],
        ),
        PlatformPlan(
            id="metro_pro",
            name_en="Metropolitan / Sub-Metro Pro",
            name_ne="महानगर / उपमहानगर प्रो",
            monthly_npr=29000,
            max_volunteers=600,
            sms_included=15000,
            features=[
                "All Wards + Multi-Coordinator",
                "Dedicated SMS Gateway Sender",
                "Hourly Encrypted Backups",
                "Priority Legal/Load SLA",
            ],
        ),
    ]
    for plan in plans:
        if db.get(PlatformPlan, plan.id) is None:
            db.add(plan)
    db.flush()


def seed_initial_production(
    db: Session,
    *,
    admin_email: str,
    admin_password: str,
    admin_name: str = "Campaign Admin",
    municipality_en: str = "Kirtipur Municipality",
    municipality_ne: str = "कीर्तिपुर नगरपालिका",
    campaign_name_en: Optional[str] = None,
    campaign_name_ne: Optional[str] = None,
    district_en: str = "Kathmandu",
    party_name_optional: str = "",
    election_date_str: str = "2027-04-28",
    num_wards: int = 6,
    candidate_profile: Optional[Dict[str, Any]] = None,
) -> Dict[str, str]:
    """Seed a clean production tenant and initial Campaign Manager user."""
    ensure_default_plans(db)

    tenant_id = "CMP-PROD-2084-01"
    if db.get(Tenant, tenant_id) is None:
        elec_date = date.fromisoformat(election_date_str)
        res_date = date.fromordinal(elec_date.toordinal() + 5)
        profile_data = candidate_profile if candidate_profile is not None else DEFAULT_CANDIDATE_PROFILE
        tenant = Tenant(
            id=tenant_id,
            campaign_name_en=(campaign_name_en or f"{municipality_en} Campaign").strip(),
            campaign_name_ne=(campaign_name_ne or f"{municipality_ne} अभियान").strip(),
            customer_type="Independent Slate",
            local_level_type="municipality",
            local_level_name_en=municipality_en,
            local_level_name_ne=municipality_ne,
            district_en=district_en,
            district_ne=district_en,
            province="Bagmati",
            party_name_optional=party_name_optional.strip(),
            election_date_ad=elec_date,
            results_date_ad=res_date,
            mayor_limit=450000,
            ward_limit=200000,
            two_factor_enforced=True,
            plan_id="municipality",
            monthly_fee_npr=14500,
            volunteers_active=0,
            volunteers_max=200,
            sms_used=0,
            sms_quota=5000,
            status="active",
            billing_status="paid",
            contact_name=admin_name,
            contact_email=admin_email,
            isolation_schema="tenant_prod_01",
            candidate_profile=profile_data,
        )
        db.add(tenant)
        db.flush()

        for n in range(1, max(1, num_wards) + 1):
            w_code = f"W{n}"
            db.add(
                Ward(
                    id=f"{tenant_id}:{w_code}",
                    tenant_id=tenant_id,
                    ward_code=w_code,
                    number=n,
                    name_en=f"Ward {n}",
                    name_ne=f"वडा {n}",
                    coordinator_name="Unassigned",
                    target_2084_votes=1000,
                    registered_voters=2000,
                )
            )

    totp_secret = pyotp.random_base32()
    user_id = "USR-PROD-ADMIN"
    if db.get(User, user_id) is None:
        db.add(
            User(
                id=user_id,
                tenant_id=tenant_id,
                email=admin_email.strip().lower(),
                password_hash=hash_password(admin_password),
                name_en=admin_name,
                name_ne=admin_name,
                role_id="campaign_manager",
                portal="private",
                requires_2fa=True,
                totp_secret=encrypt_totp_secret(totp_secret),
                is_active=True,
            )
        )
    db.commit()
    provisioning_uri = pyotp.TOTP(totp_secret).provisioning_uri(
        name=admin_email, issuer_name="NirvachanOps"
    )
    return {
        "tenantId": tenant_id,
        "email": admin_email,
        "totpSecret": totp_secret,
        "provisioningUri": provisioning_uri,
    }


def update_tenant_content(
    db: Session,
    *,
    tenant_id: Optional[str] = None,
    use_default_sample: bool = False,
    candidate_profile_override: Optional[Dict[str, Any]] = None,
    profile_patch: Optional[Dict[str, Any]] = None,
    campaign_name_en: Optional[str] = None,
    campaign_name_ne: Optional[str] = None,
    municipality_en: Optional[str] = None,
    municipality_ne: Optional[str] = None,
    district_en: Optional[str] = None,
    party_name_optional: Optional[str] = None,
    election_date_str: Optional[str] = None,
    mayor_limit: Optional[int] = None,
    ward_limit: Optional[int] = None,
) -> Dict[str, Any]:
    """Update campaign metadata and public candidate_profile content on an existing tenant."""
    if tenant_id:
        tenant = db.get(Tenant, tenant_id)
    else:
        tenant = db.query(Tenant).order_by(Tenant.created_at).first()
    if tenant is None:
        raise ValueError("No tenant found to update content.")

    if campaign_name_en is not None:
        tenant.campaign_name_en = campaign_name_en.strip()
    if campaign_name_ne is not None:
        tenant.campaign_name_ne = campaign_name_ne.strip()
    if municipality_en is not None:
        tenant.local_level_name_en = municipality_en.strip()
    if municipality_ne is not None:
        tenant.local_level_name_ne = municipality_ne.strip()
    if district_en is not None:
        tenant.district_en = district_en.strip()
        tenant.district_ne = district_en.strip()
    if party_name_optional is not None:
        tenant.party_name_optional = party_name_optional.strip()
    if election_date_str is not None:
        elec_date = date.fromisoformat(election_date_str)
        tenant.election_date_ad = elec_date
        tenant.results_date_ad = date.fromordinal(elec_date.toordinal() + 5)
    if mayor_limit is not None:
        tenant.mayor_limit = mayor_limit
    if ward_limit is not None:
        tenant.ward_limit = ward_limit

    if use_default_sample:
        tenant.candidate_profile = dict(DEFAULT_CANDIDATE_PROFILE)
    elif candidate_profile_override is not None:
        tenant.candidate_profile = candidate_profile_override
    elif profile_patch:
        current = dict(tenant.candidate_profile or DEFAULT_CANDIDATE_PROFILE)
        for key, val in profile_patch.items():
            if val is not None:
                current[key] = val
        tenant.candidate_profile = current

    db.commit()
    db.refresh(tenant)
    return {
        "tenantId": tenant.id,
        "campaignNameEn": tenant.campaign_name_en,
        "campaignNameNe": tenant.campaign_name_ne,
        "localLevelNameEn": tenant.local_level_name_en,
        "electionDateAd": tenant.election_date_ad.isoformat(),
        "candidateNameEn": (tenant.candidate_profile or {}).get("candidateNameEn"),
    }


def seed_demo_data(db: Session) -> None:
    """Seed the complete Kirtipur 2084 demo dataset matching frontend/src/data/demoData.js."""
    ensure_default_plans(db)

    main_tid = "CMP-KTP-2084-01"
    if db.get(Tenant, main_tid) is not None:
        return

    tenants = [
        Tenant(
            id=main_tid,
            campaign_name_en="Hamro Kirtipur — Ward & Mayoral Campaign",
            campaign_name_ne="हाम्रो कीर्तिपुर — नगर तथा वडा अभियान",
            customer_type="Independent Slate",
            local_level_type="municipality",
            local_level_name_en="Kirtipur Municipality",
            local_level_name_ne="कीर्तिपुर नगरपालिका",
            district_en="Kathmandu",
            district_ne="काठमाडौँ",
            province="Bagmati",
            party_name_optional="Independent Civic Alliance (स्वतन्त्र नागरिक समूह)",
            election_date_ad=date(2027, 4, 28),
            results_date_ad=date(2027, 5, 3),
            mayor_limit=450000,
            ward_limit=200000,
            two_factor_enforced=True,
            last_backup_at=datetime(2027, 4, 19, 6, 0, tzinfo=timezone.utc),
            plan_id="municipality",
            monthly_fee_npr=14500,
            volunteers_active=48,
            volunteers_max=200,
            sms_used=2140,
            sms_quota=5000,
            status="active",
            billing_status="paid",
            contact_name="Arjun Gautam",
            contact_email="admin@kirtipur2084.org.np",
            isolation_schema="tenant_ktp_01 (AES-256)",
            candidate_profile=DEFAULT_CANDIDATE_PROFILE,
        ),
        Tenant(
            id="CMP-LTP-2084-02",
            campaign_name_en="Lalitpur Ward 12 Civic Committee",
            campaign_name_ne="ललितपुर वडा १२ नागरिक समिति",
            customer_type="Party Ward Unit",
            local_level_type="metropolitan",
            local_level_name_en="Lalitpur Metropolitan City",
            local_level_name_ne="ललितपुर महानगरपालिका",
            district_en="Lalitpur",
            district_ne="ललितपुर",
            province="Bagmati",
            election_date_ad=date(2027, 4, 28),
            results_date_ad=date(2027, 5, 3),
            mayor_limit=750000,
            ward_limit=350000,
            plan_id="dry_run",
            monthly_fee_npr=4500,
            volunteers_active=22,
            volunteers_max=35,
            sms_used=620,
            sms_quota=1000,
            status="active",
            billing_status="paid",
            contact_name="Prakash Shakya",
            contact_email="w12@lalitpurunit.org.np",
            isolation_schema="tenant_ltp_02 (AES-256)",
            candidate_profile=DEFAULT_CANDIDATE_PROFILE,
        ),
        Tenant(
            id="CMP-PKR-2084-03",
            campaign_name_en="Pokhara Clean City Mayoral Campaign",
            campaign_name_ne="पोखरा स्वच्छ सहर अभियान",
            customer_type="Candidate",
            local_level_type="metropolitan",
            local_level_name_en="Pokhara Metropolitan City",
            local_level_name_ne="पोखरा महानगरपालिका",
            district_en="Kaski",
            district_ne="कास्की",
            province="Gandaki",
            election_date_ad=date(2027, 4, 28),
            results_date_ad=date(2027, 5, 3),
            mayor_limit=750000,
            ward_limit=350000,
            plan_id="metro_pro",
            monthly_fee_npr=29000,
            volunteers_active=312,
            volunteers_max=600,
            sms_used=11850,
            sms_quota=15000,
            status="active",
            billing_status="overdue",
            contact_name="Sandhya Gurung",
            contact_email="ops@pokharaclean.np",
            isolation_schema="tenant_pkr_03 (AES-256)",
            candidate_profile=DEFAULT_CANDIDATE_PROFILE,
        ),
    ]
    db.add_all(tenants)
    db.flush()

    demo_secret = encrypt_totp_secret(pyotp.random_base32())
    users = [
        User(
            id="ACC-MGR",
            tenant_id=main_tid,
            email="admin@kirtipur2084.org.np",
            password_hash=hash_password("demo-admin-2084"),
            name_en="Arjun Gautam (Campaign Admin)",
            name_ne="अर्जुन गौतम (अभियान प्रशासक)",
            role_id="campaign_manager",
            portal="private",
            requires_2fa=True,
            totp_secret=demo_secret,
        ),
        User(
            id="ACC-PLT",
            tenant_id=None,
            email="operator@nirvachanops.np",
            password_hash=hash_password("platform-admin-2084"),
            name_en="Sita Sharma (Platform Operator)",
            name_ne="सीता शर्मा (प्लेटफर्म अपरेटर)",
            role_id="platform_admin",
            portal="platform",
            requires_2fa=True,
            totp_secret=demo_secret,
        ),
        User(
            id="ACC-W3",
            tenant_id=main_tid,
            email="binita.w3@kirtipur2084.org.np",
            password_hash=hash_password("ward3-coord-2084"),
            name_en="Binita Shrestha (Ward 3 Coord)",
            name_ne="बिनिता श्रेष्ठ (वडा ३ संयोजक)",
            role_id="ward_coordinator",
            portal="private",
            assigned_ward_id="W3",
            requires_2fa=False,
        ),
        User(
            id="ACC-VOL",
            tenant_id=main_tid,
            email="asha.vol@kirtipur2084.org.np",
            password_hash=hash_password("volunteer-2084"),
            name_en="Asha Maharjan (Volunteer)",
            name_ne="आशा महर्जन (स्वयंसेवक)",
            role_id="volunteer",
            portal="private",
            assigned_ward_id="W3",
            requires_2fa=False,
        ),
        User(
            id="ACC-FIN",
            tenant_id=main_tid,
            email="finance@kirtipur2084.org.np",
            password_hash=hash_password("finance-2084"),
            name_en="Hari Prasad Poudel (Finance)",
            name_ne="हरि प्रसाद पौडेल (आर्थिक)",
            role_id="finance_officer",
            portal="private",
            requires_2fa=True,
            totp_secret=demo_secret,
        ),
        User(
            id="ACC-POL",
            tenant_id=main_tid,
            email="desk@kirtipur2084.org.np",
            password_hash=hash_password("polling-2084"),
            name_en="Meena Tamang (Polling Desk)",
            name_ne="मिना तामाङ (मतदान डेस्क)",
            role_id="polling_desk",
            portal="private",
            requires_2fa=False,
        ),
        User(
            id="ACC-SYS",
            tenant_id=main_tid,
            email="sysadmin@kirtipur2084.org.np",
            password_hash=hash_password("sysadmin-2084"),
            name_en="Kiran Rajbhandari (System Admin)",
            name_ne="किरण राजभण्डारी (प्रणाली प्रशासक)",
            role_id="system_admin",
            portal="private",
            requires_2fa=False,
        ),
        User(
            id="ACC-CAN",
            tenant_id=main_tid,
            email="candidate@kirtipur2084.org.np",
            password_hash=hash_password("candidate-2084"),
            name_en="Dr. Rameshwar Maharjan (Candidate)",
            name_ne="डा. रामेश्वर महर्जन (उम्मेदवार)",
            role_id="candidate",
            portal="private",
            requires_2fa=False,
        ),
    ]
    db.add_all(users)

    wards_data = [
        ("W1", 1, "Ward 1 · Baghbhairav", "वडा १ · बाघभैरव", "Suman Maharjan", 184, 1420, 1236, 1650, 3120),
        ("W2", 2, "Ward 2 · Devdhoka", "वडा २ · देवढोका", "Prakash Tandukar", -92, 1180, 1088, 1410, 2680),
        ("W3", 3, "Ward 3 · Nagaon", "वडा ३ · नगाउँ", "Binita Shrestha", -38, 1310, 1272, 1580, 2940),
        ("W4", 4, "Ward 4 · Chobhar", "वडा ४ · चोभार", "Ramesh KC", 312, 1590, 1278, 1780, 3340),
        ("W5", 5, "Ward 5 · Panga", "वडा ५ · पाँगा", "Nabin Dangol", -215, 1495, 1280, 1620, 3190),
        ("W6", 6, "Ward 6 · Taudaha", "वडा ६ · टौदह", "Kamala Thapa", 64, 1120, 1056, 1350, 2490),
    ]
    for code, num, ne, nn, coord, m22, w22, r22, t84, reg in wards_data:
        db.add(
            Ward(
                id=f"{main_tid}:{code}",
                tenant_id=main_tid,
                ward_code=code,
                number=num,
                name_en=ne,
                name_ne=nn,
                coordinator_name=coord,
                margin_2022=m22,
                winner_2022_votes=w22,
                runner_up_2022_votes=r22,
                target_2084_votes=t84,
                registered_voters=reg,
            )
        )

    toles_raw = [
        ("T101", "W1", "Baghbhairav Chowk", "बाघभैरव चोक", 260, 198, 24, 8, "strong", "2027-04-14", "Suman Maharjan", "Team A1 (18)", 18, "40,40 165,40 155,135 45,140", 102, 88, [85.2748, 27.6750], [[[85.2731, 27.6763], [85.2764, 27.6764], [85.2766, 27.6737], [85.2730, 27.6738], [85.2731, 27.6763]]]),
        ("T102", "W1", "Layaku", "लायकु", 210, 112, 30, 5, "contested", "2027-04-15", "Suman Maharjan", "Team A2 (14)", 14, "165,40 275,45 260,145 155,135", 214, 90, [85.2782, 27.6758], [[[85.2764, 27.6773], [85.2800, 27.6771], [85.2798, 27.6743], [85.2766, 27.6744], [85.2764, 27.6773]]]),
        ("T103", "W1", "Sagal Tole", "सागल टोल", 190, 144, 18, 4, "strong", "2027-04-14", "Suman Maharjan", "Team A3 (12)", 12, "45,140 155,135 160,230 50,225", 104, 182, [85.2712, 27.6768], [[[85.2693, 27.6783], [85.2730, 27.6782], [85.2730, 27.6753], [85.2694, 27.6755], [85.2693, 27.6783]]]),
        ("T201", "W2", "Devdhoka Bazaar", "देवढोका बजार", 240, 92, 35, 9, "contested", "2027-04-16", "Prakash Tandukar", "Team B1 (22)", 22, "275,45 405,40 395,140 260,145", 336, 92, [85.2732, 27.6815], [[[85.2711, 27.6832], [85.2752, 27.6831], [85.2753, 27.6798], [85.2713, 27.6799], [85.2711, 27.6832]]]),
        ("T202", "W2", "Chilancho", "चिलन्चो", 180, 68, 21, 6, "weak", "2027-04-15", "Prakash Tandukar", "Team B2 (15)", 15, "405,40 530,50 515,150 395,140", 462, 95, [85.2772, 27.6796], [[[85.2753, 27.6814], [85.2792, 27.6812], [85.2794, 27.6778], [85.2754, 27.6780], [85.2753, 27.6814]]]),
        ("T203", "W2", "Khasibazaar", "खसीबजार", 220, 138, 26, 7, "contested", "2027-04-16", "Prakash Tandukar", "Team B3 (19)", 19, "260,145 395,140 400,235 270,240", 332, 190, [85.2822, 27.6852], [[[85.2798, 27.6872], [85.2846, 27.6870], [85.2844, 27.6832], [85.2797, 27.6834], [85.2798, 27.6872]]]),
        ("T301", "W3", "Nagaon Main", "नगाउँ मुख्य", 280, 126, 38, 10, "contested", "2027-04-17", "Binita Shrestha", "Turf A (21)", 21, "530,50 660,45 655,145 515,150", 590, 98, [85.2742, 27.6716], [[[85.2722, 27.6733], [85.2762, 27.6732], [85.2760, 27.6699], [85.2721, 27.6701], [85.2722, 27.6733]]]),
        ("T302", "W3", "Khatri Chhap", "खत्री छाप", 230, 84, 29, 4, "contested", "2027-04-17", "Binita Shrestha", "Turf B (17)", 17, "660,45 760,55 755,165 655,145", 708, 104, [85.2695, 27.6725], [[[85.2672, 27.6744], [85.2718, 27.6742], [85.2719, 27.6707], [85.2674, 27.6708], [85.2672, 27.6744]]]),
        ("T303", "W3", "Dhalpa", "ढल्पा", 195, 152, 15, 3, "strong", "2027-04-16", "Binita Shrestha", "Turf C (16)", 16, "515,150 655,145 650,250 520,245", 586, 198, [85.2784, 27.6720], [[[85.2764, 27.6737], [85.2806, 27.6736], [85.2804, 27.6702], [85.2762, 27.6703], [85.2764, 27.6737]]]),
        ("T401", "W4", "Chobhar Gorge", "चोभार गल्छी", 250, 205, 19, 5, "strong", "2027-04-15", "Ramesh KC", "Team D1 (20)", 20, "50,225 160,230 165,355 55,360", 108, 292, [85.2910, 27.6665], [[[85.2886, 27.6686], [85.2935, 27.6684], [85.2932, 27.6644], [85.2884, 27.6646], [85.2886, 27.6686]]]),
        ("T402", "W4", "Jal Binayak", "जल विनायक", 225, 162, 22, 6, "strong", "2027-04-15", "Ramesh KC", "Team D2 (14)", 14, "160,230 270,240 275,360 165,355", 218, 296, [85.2902, 27.6620], [[[85.2878, 27.6640], [85.2928, 27.6638], [85.2925, 27.6598], [85.2876, 27.6600], [85.2878, 27.6640]]]),
        ("T403", "W4", "Adinath Hill", "आदिनाथ डाँडा", 185, 104, 25, 4, "contested", "2027-04-16", "Ramesh KC", "Team D3 (13)", 13, "55,360 165,355 170,460 65,455", 114, 408, [85.2852, 27.6668], [[[85.2828, 27.6688], [85.2876, 27.6686], [85.2875, 27.6648], [85.2829, 27.6650], [85.2828, 27.6688]]]),
        ("T501", "W5", "Panga Buspark", "पाँगा बसपार्क", 295, 110, 44, 12, "weak", "2027-04-17", "Nabin Dangol", "Team E1 (24)", 24, "270,240 400,235 405,365 275,360", 338, 300, [85.2746, 27.6680], [[[85.2725, 27.6697], [85.2767, 27.6696], [85.2766, 27.6662], [85.2724, 27.6664], [85.2725, 27.6697]]]),
        ("T502", "W5", "Bhatkepati", "भत्केपाटी", 240, 76, 32, 8, "contested", "2027-04-17", "Nabin Dangol", "Team E2 (19)", 19, "400,235 520,245 515,365 405,365", 460, 302, [85.2704, 27.6668], [[[85.2681, 27.6688], [85.2722, 27.6686], [85.2721, 27.6648], [85.2680, 27.6650], [85.2681, 27.6688]]]),
        ("T503", "W5", "Bishnudevi", "विष्णुदेवी", 215, 98, 24, 5, "weak", "2027-04-16", "Nabin Dangol", "Team E3 (15)", 15, "275,360 405,365 400,460 270,455", 338, 410, [85.2788, 27.6668], [[[85.2768, 27.6688], [85.2810, 27.6686], [85.2808, 27.6648], [85.2767, 27.6650], [85.2768, 27.6688]]]),
        ("T601", "W6", "Taudaha Lake", "टौदह ताल", 205, 148, 18, 4, "strong", "2027-04-16", "Kamala Thapa", "Team F1 (16)", 16, "655,145 755,165 750,300 650,250", 702, 215, [85.2822, 27.6495], [[[85.2796, 27.6518], [85.2848, 27.6516], [85.2845, 27.6472], [85.2794, 27.6474], [85.2796, 27.6518]]]),
        ("T602", "W6", "Bosan", "बोसन", 175, 78, 21, 7, "contested", "2027-04-17", "Kamala Thapa", "Team F2 (14)", 14, "520,245 650,250 645,380 515,365", 582, 310, [85.2734, 27.6485], [[[85.2708, 27.6508], [85.2760, 27.6506], [85.2758, 27.6462], [85.2706, 27.6464], [85.2708, 27.6508]]]),
        ("T603", "W6", "Chalnakhel", "चाल्नाखेल", 220, 132, 27, 6, "weak", "2027-04-15", "Kamala Thapa", "Team F3 (18)", 18, "650,250 750,300 740,455 645,380", 696, 346, [85.2775, 27.6445], [[[85.2748, 27.6468], [85.2802, 27.6466], [85.2800, 27.6422], [85.2746, 27.6424], [85.2748, 27.6468]]]),
    ]
    for row in toles_raw:
        sid, wcode, nen, nne, hh, met, nh, dnv, rat, rdate, rby, tname, tsize, poly, cx, cy, gc, gp = row
        db.add(
            Tole(
                id=f"{main_tid}:{sid}",
                short_id=sid,
                tenant_id=main_tid,
                ward_code=wcode,
                name_en=nen,
                name_ne=nne,
                households_est=hh,
                met=met,
                not_home=nh,
                do_not_visit=dnv,
                rating=rat,
                rated_date=date.fromisoformat(rdate),
                rated_by=rby,
                turf_team_name=tname,
                team_size=tsize,
                polygon=poly,
                cx=cx,
                cy=cy,
                geo_center=gc,
                geo_polygon=gp,
            )
        )

    stations_raw = [
        ("PS1", "KTP-01-A", "W1", "Baghbhairav Primary School", "बाघभैरव प्रा.वि.", 1620, 1095, 118, 115, 85.2752, 27.6748, "normal", "Sanjay Maharjan", "9841-101-201", "Reema Shakya", True, False, {"mayor": 482, "deputy": 465, "wardChair": 495, "woman": 470, "dalitWoman": 462, "open1": 458, "open2": 441}),
        ("PS2", "KTP-01-B", "W1", "Janasewa Secondary School", "जनसेवा मा.वि.", 1500, 980, 205, 120, 85.2788, 27.6768, "normal", "Prativa Bajracharya", "9841-101-202", "Bikram Basnet", True, False, {"mayor": 421, "deputy": 410, "wardChair": 438, "woman": 405, "dalitWoman": 398, "open1": 390, "open2": 384}),
        ("PS3", "KTP-02-A", "W2", "Mangal Multiple Campus", "मंगल बहुमुखी क्याम्पस", 2680, 1712, 350, 125, 85.2762, 27.6805, "attention", "Niraj Tandukar", "9803-201-301", "Sujata Mali", True, False, {"mayor": 690, "deputy": 672, "wardChair": 655, "woman": 660, "dalitWoman": 642, "open1": 635, "open2": 618}),
        ("PS4", "KTP-03-A", "W3", "Nagaon Community Hall", "नगाउँ सामुदायिक भवन", 1540, 1044, 590, 122, 85.2738, 27.6719, "normal", "Asha Maharjan", "9841-220-101", "Suresh Singh", True, True, {"mayor": 492, "deputy": 480, "wardChair": 510, "woman": 476, "dalitWoman": 469, "open1": 461, "open2": 448}),
        ("PS5", "KTP-03-B", "W3", "Dhalpa Bal Bikash Kendra", "ढल्पा बाल विकास केन्द्र", 1400, 918, 690, 132, 85.2776, 27.6726, "normal", "Rohan Shrestha", "9841-220-102", "Gita Thapa", True, False, {"mayor": 418, "deputy": 404, "wardChair": 429, "woman": 401, "dalitWoman": 392, "open1": 388, "open2": 375}),
        ("PS6", "KTP-04-A", "W4", "Chobhar Adarsha Secondary", "चोभार आदर्श मा.वि.", 3340, 2210, 148, 315, 85.2885, 27.6668, "normal", "Sabin KC", "9851-401-401", "Anita Adhikari", True, True, {"mayor": 1020, "deputy": 995, "wardChair": 1048, "woman": 980, "dalitWoman": 960, "open1": 952, "open2": 938}),
        ("PS7", "KTP-05-A", "W5", "Panga Secondary School", "पाँगा मा.वि.", 3190, 1945, 365, 335, 85.2748, 27.6682, "incident", "Anil Dangol", "9849-550-105", "Kamal Magar", False, False, {"mayor": 785, "deputy": 760, "wardChair": 774, "woman": 750, "dalitWoman": 742, "open1": 730, "open2": 719}),
        ("PS8", "KTP-06-A", "W6", "Taudaha Rastriya School", "टौदह राष्ट्रिय विद्यालय", 2490, 1680, 675, 265, 85.2816, 27.6502, "normal", "Urmila Lama", "9813-601-601", "Govinda Poudel", True, False, {"mayor": 742, "deputy": 720, "wardChair": 756, "woman": 718, "dalitWoman": 704, "open1": 696, "open2": 682}),
    ]
    for ps in stations_raw:
        sid, code, wcode, nen, nne, reg, turn, x, y, lng, lat, st, aname, aphone, rname, achk, much, cnts = ps
        db.add(
            PollingStation(
                id=f"{main_tid}:{sid}",
                short_id=sid,
                tenant_id=main_tid,
                code=code,
                ward_code=wcode,
                name_en=nen,
                name_ne=nne,
                registered_voters=reg,
                turnout_reported=turn,
                x=x,
                y=y,
                lng=lng,
                lat=lat,
                status=st,
                agent_name=aname,
                agent_phone=aphone,
                relief_agent_name=rname,
                agent_checked_in=achk,
                muchulka_signed=much,
                counts=cnts,
            )
        )

    voters_raw = [
        ("V01", "Ram Bahadur Maharjan", "राम बहादुर महर्जन", "04512891", "W3", "PS4"),
        ("V02", "Sita Devi Shrestha", "सीता देवी श्रेष्ठ", "04512892", "W3", "PS4"),
        ("V03", "Hari Krishna Maharjan", "हरि कृष्ण महर्जन", "04512904", "W3", "PS4"),
        ("V04", "Laxmi Maya Dangol", "लक्ष्मी माया डंगोल", "04512918", "W3", "PS4"),
        ("V05", "Bishnu Prasad Khatri", "विष्णु प्रसाद खत्री", "04513011", "W3", "PS5"),
        ("V06", "Gita Kumari Thapa", "गीता कुमारी थापा", "04513045", "W3", "PS5"),
        ("V07", "Dipak Raj Maharjan", "दिपक राज महर्जन", "04513088", "W3", "PS5"),
        ("V08", "Anjana Tuladhar", "अन्जना तुलाधर", "04513102", "W3", "PS4"),
        ("V09", "Suresh Man Singh", "सुरेश मान सिंह", "04513140", "W3", "PS5"),
        ("V10", "Mina Kumari Tamang", "मिना कुमारी तामाङ", "04513177", "W3", "PS5"),
        ("V11", "Nabin Chandra Shakya", "नविन चन्द्र शाक्य", "04510112", "W1", "PS1"),
        ("V12", "Pabitra Devi Maharjan", "पवित्रा देवी महर्जन", "04510185", "W1", "PS1"),
        ("V13", "Kiran Bahadur Basnet", "किरण बहादुर बस्नेत", "04510421", "W1", "PS2"),
        ("V14", "Rupa Laxmi Bajracharya", "रुपा लक्ष्मी बज्राचार्य", "04511203", "W2", "PS3"),
        ("V15", "Rajesh Tandukar", "राजेश तण्डुकार", "04511244", "W2", "PS3"),
        ("V16", "Shanta Maya KC", "शान्ता माया केसी", "04514019", "W4", "PS6"),
        ("V17", "Bikram Adhikari", "विक्रम अधिकारी", "04514072", "W4", "PS6"),
        ("V18", "Sabita Magar", "सबिता मगर", "04515008", "W5", "PS7"),
        ("V19", "Mohan Lal Dangol", "मोहन लाल डंगोल", "04515091", "W5", "PS7"),
        ("V20", "Urmila Lama", "उर्मिला लामा", "04516033", "W6", "PS8"),
        ("V21", "Govinda Prasad Poudel", "गोविन्द प्रसाद पौडेल", "04516075", "W6", "PS8"),
        ("V22", "Prem Narayan Maharjan", "प्रेम नारायण महर्जन", "04513209", "W3", "PS4"),
    ]
    for vid, nen, nne, vnum, wcode, psid in voters_raw:
        db.add(
            Voter(
                id=f"{main_tid}:{vid}",
                short_id=vid,
                tenant_id=main_tid,
                name_en=nen,
                name_ne=nne,
                voter_number=vnum,
                ward_code=wcode,
                polling_station_id=f"{main_tid}:{psid}",
            )
        )

    visits_raw = [
        ("VIS-101", "W3", "T301", "NG-104 (Near Pipal Bot)", "met", "VOL-01", "Asha Maharjan", "2027-04-19T09:15:00", False),
        ("VIS-102", "W3", "T301", "NG-105 (Corner House)", "not_home", "VOL-01", "Asha Maharjan", "2027-04-19T09:32:00", False),
        ("VIS-103", "W3", "T301", "NG-106 (Gate #12)", "do_not_visit", "VOL-01", "Asha Maharjan", "2027-04-19T09:50:00", False),
        ("VIS-104", "W3", "T302", "KC-210 (North Lane)", "met", "VOL-02", "Rohan Shrestha", "2027-04-18T11:20:00", False),
        ("VIS-105", "W3", "T303", "DH-044 (Temple Side)", "met", "VOL-03", "Saraswati KC", "2027-04-18T15:40:00", False),
        ("VIS-106", "W2", "T201", "DD-019 (Bazaar Rd)", "met", "VOL-04", "Bikash Tandukar", "2027-04-17T16:10:00", False),
        ("VIS-107", "W5", "T501", "PG-302 (Buspark)", "not_home", "VOL-05", "Anil Dangol", "2027-04-17T17:25:00", False),
        ("VIS-108", "W3", "T301", "TEST-01 (Dry Run House)", "met", "VOL-01", "Asha Maharjan", "2027-04-10T20:15:00", True),
        ("VIS-109", "W1", "T101", "LY-012 (Durbar Chowk)", "met", "VOL-04", "Bikash Tandukar", "2027-04-19T08:45:00", False),
        ("VIS-110", "W2", "T202", "BG-108 (Bagh Bhairab)", "met", "VOL-04", "Bikash Tandukar", "2027-04-19T10:05:00", False),
        ("VIS-111", "W5", "T502", "PG-410 (Tole Gate)", "met", "VOL-05", "Anil Dangol", "2027-04-18T09:10:00", False),
        ("VIS-112", "W3", "T301", "NG-110 (Upper Tap)", "met", "VOL-01", "Asha Maharjan", "2027-04-17T10:20:00", False),
        ("VIS-113", "W4", "T401", "CH-022 (Hill Slope)", "met", "VOL-05", "Anil Dangol", "2027-04-16T11:15:00", False),
        ("VIS-114", "W3", "T301", "NG-098 (School Lane)", "met", "VOL-01", "Asha Maharjan", "2027-04-16T14:40:00", False),
        ("VIS-115", "W3", "T302", "KC-198 (East Chowk)", "not_home", "VOL-02", "Rohan Shrestha", "2027-04-16T16:05:00", False),
        ("VIS-116", "W2", "T201", "DD-014 (Mandir Path)", "met", "VOL-04", "Bikash Tandukar", "2027-04-15T09:30:00", False),
        ("VIS-117", "W3", "T301", "NG-084 (Courtyard #4)", "met", "VOL-01", "Asha Maharjan", "2027-04-15T10:50:00", False),
        ("VIS-118", "W5", "T501", "PG-290 (South Alley)", "met", "VOL-05", "Anil Dangol", "2027-04-15T16:20:00", False),
        ("VIS-119", "W1", "T102", "LY-041 (Heritage Trail)", "met", "VOL-04", "Bikash Tandukar", "2027-04-14T10:10:00", False),
        ("VIS-120", "W3", "T303", "DH-031 (Ward Gate)", "not_home", "VOL-03", "Saraswati KC", "2027-04-14T15:05:00", False),
        ("VIS-121", "W3", "T301", "NG-071 (Pipal Chowk)", "met", "VOL-01", "Asha Maharjan", "2027-04-13T09:40:00", False),
        ("VIS-122", "W3", "T302", "KC-176 (Campus Side)", "met", "VOL-02", "Rohan Shrestha", "2027-04-13T11:30:00", False),
        ("VIS-123", "W4", "T402", "CH-015 (Bridge Corner)", "do_not_visit", "VOL-05", "Anil Dangol", "2027-04-13T16:45:00", False),
        ("VIS-124", "W2", "T201", "DD-009 (Lower Galli)", "met", "VOL-04", "Bikash Tandukar", "2027-04-12T10:00:00", False),
        ("VIS-125", "W3", "T301", "NG-060 (Stone Spout)", "met", "VOL-01", "Asha Maharjan", "2027-04-12T14:30:00", False),
        ("VIS-126", "W5", "T501", "PG-255 (Main Road)", "not_home", "VOL-05", "Anil Dangol", "2027-04-12T17:10:00", False),
        ("VIS-127", "W1", "T101", "LY-003 (Chilancho)", "met", "VOL-04", "Bikash Tandukar", "2027-04-11T08:50:00", False),
        ("VIS-128", "W3", "T301", "NG-048 (South Gate)", "met", "VOL-01", "Asha Maharjan", "2027-04-11T10:15:00", False),
        ("VIS-129", "W3", "T302", "KC-155 (Field Track)", "met", "VOL-02", "Rohan Shrestha", "2027-04-11T15:25:00", False),
        ("VIS-130", "W3", "T303", "DH-018 (Dhalpa Chowk)", "met", "VOL-03", "Saraswati KC", "2027-04-11T16:40:00", False),
    ]
    for vsid, wcode, tid, hlbl, st, vid, vname, ts, train in visits_raw:
        db.add(
            Visit(
                id=f"{main_tid}:{vsid}",
                short_id=vsid,
                tenant_id=main_tid,
                ward_code=wcode,
                tole_id=f"{main_tid}:{tid}",
                house_label=hlbl,
                status=st,
                volunteer_id=vid,
                volunteer_name=vname,
                visited_at=datetime.fromisoformat(ts),
                is_training=train,
                synced=True,
                client_offline_id=vsid,
            )
        )

    issues_raw = [
        ("ISS-01", "W3", "T301", "Drinking Water Supply", "खानेपानी आपूर्ति", "Irregular Melamchi & stone spout distribution in upper Nagaon; pressure drops after 6:30 AM.", 34, 24, "2027-04-19", "escalated", "urgent", "Binita Shrestha (Ward 3)", "KUKL Kirtipur Branch", True, [("N-1", "Asha Maharjan", "2027-04-18 10:15", "Verified low pressure at 14 households near Pipal Bot and upper Nagaon tap."), ("N-2", "Binita Shrestha", "2027-04-19 08:40", "Filed written ward request #2084-31 with KUKL Kirtipur valve operator; inspection set for Tuesday 7 AM.")]),
        ("ISS-02", "W5", "T501", "Roads & Drainage", "सडक र ढल निकास", "Blocked stormwater drain near Panga Buspark causing ankle-deep waterlogging during pre-monsoon rain.", 29, 31, "2027-04-18", "verified", "urgent", "Nabin Dangol (Ward 5)", "Kirtipur Municipality Engineering Desk", True, [("N-3", "Anil Dangol", "2027-04-17 16:45", "Measured 45m silted culvert section; shopkeepers confirmed blockage started after road widening.")]),
        ("ISS-03", "W2", "T201", "Waste Management", "फोहोर व्यवस्थापन", "Need predictable Tuesday/Friday segregated pickup timing in narrow Devdhoka inner lanes.", 21, 15, "2027-04-18", "reported", "normal", "Prakash Tandukar (Ward 2)", "Municipal Sanitation Unit", False, [("N-4", "Bikash Tandukar", "2027-04-18 11:20", "Tractors cannot enter inner galli; residents asked for 7:00 AM handcart pickup point at Chowk.")]),
        ("ISS-04", "W3", "T302", "Streetlights & Safety", "सडक बत्ती र सुरक्षा", "12 solar streetlights non-functional along Khatri Chhap evening footpath near campus route.", 18, None, "2027-04-17", "resolved", "normal", "Binita Shrestha (Ward 3)", "Ward 3 Maintenance Team", False, [("N-5", "Rohan Shrestha", "2027-04-16 17:50", "Mapped 12 dead battery/panel poles from Khatri Chhap gate to turning."), ("N-6", "Binita Shrestha", "2027-04-18 14:10", "Ward technician replaced fuses on 9 poles; remaining 3 batteries scheduled next week.")]),
        ("ISS-05", "W1", "T102", "Heritage & Tourism Infra", "सम्पदा र पर्यटन पूर्वाधार", "Loose stone paving slabs around Layaku heritage trail creating trip hazard for elderly residents.", 14, 14, "2027-04-16", "verified", "normal", "Suman Maharjan (Ward 1)", "Ward 1 Heritage Committee", True, []),
        ("ISS-06", "W4", "T403", "Health Post Medicine", "स्वास्थ्य चौकी औषधि", "Senior citizen blood-pressure screening and regular hypertension medicine stock at Chobhar health post.", 16, 11, "2027-04-16", "escalated", "urgent", "Ramesh KC (Ward 4)", "Municipal Health Section", True, [("N-7", "Ramesh KC", "2027-04-17 09:30", "Confirmed Amlodipine stock ran out for 6 days last month; raised requisition with municipal health officer.")]),
    ]
    for isid, wcode, tid, ten, tne, summ, cc, cp, dt, st, prio, ass, esc, mpledge, notes in issues_raw:
        iss_pk = f"{main_tid}:{isid}"
        db.add(
            Issue(
                id=iss_pk,
                short_id=isid,
                tenant_id=main_tid,
                ward_code=wcode,
                tole_id=tid,
                topic_en=ten,
                topic_ne=tne,
                summary_en=summ,
                count_current=cc,
                count_prev=cp,
                date=date.fromisoformat(dt),
                status=st,
                priority=prio,
                assigned_to=ass,
                escalated_agency=esc,
                manifesto_pledge=mpledge,
                source="staff",
            )
        )
        for nid, author, tlabel, text in notes:
            db.add(
                IssueNote(
                    id=f"{iss_pk}:{nid}",
                    short_id=nid,
                    issue_id=iss_pk,
                    author=author,
                    time_label=tlabel,
                    text=text,
                )
            )

    for fid, name, phone, wcode, tid, topic, dt, st in [
        ("FU-01", "Krishna Prasad Maharjan", "9841-XXX-104", "W3", "T301", "Drinking Water Supply · Pipeline valve leak at Ward 3 north tap", "2027-04-18", "open"),
        ("FU-02", "Sunita Dangol", "9851-XXX-289", "W5", "T501", "Roads & Drainage · Requesting ward engineer inspection near Buspark", "2027-04-17", "in_progress"),
        ("FU-03", "Hari Saran KC", "9803-XXX-512", "W3", "T302", "Streetlights & Safety · Ward solar lamp list follow-up", "2027-04-16", "resolved"),
    ]:
        db.add(
            FollowUp(
                id=f"{main_tid}:{fid}",
                short_id=fid,
                tenant_id=main_tid,
                name=name,
                phone=phone,
                ward_code=wcode,
                tole_id=tid,
                topic=topic,
                consent_given=True,
                consent_text_ne=CONSENT_TEXT_NE,
                date=date.fromisoformat(dt),
                status=st,
            )
        )

    tx_raw = [
        ("TX-01", "income", "Candidate Self-Contribution", "Campaign Bank Account (Nabil #041)", "bank", 300000, "Mayor", "RCP-2084-001", True, "2027-04-11"),
        ("TX-02", "income", "Supporter Donation", "Surya Man Shrestha (Bank Transfer)", "bank", 50000, "Mayor", "RCP-2084-002", True, "2027-04-12"),
        ("TX-03", "expense", "Publicity & Print", "Kirtipur Offset Press (Manifesto Pamphlets)", "bank", 145000, "Mayor", "INV-8812", True, "2027-04-13"),
        ("TX-04", "expense", "Office & Volunteer Meals", "Nagaon Khaja Ghar (Field Volunteers)", "cash", 22500, "Mayor", "BILL-419", True, "2027-04-15"),
        ("TX-05", "expense", "Rally & Sound System", "Valley Sound & Stage Services", "bank", 118000, "Mayor", "INV-9024", True, "2027-04-16"),
        ("TX-06", "expense", "Transport (Materials Only)", "Local Delivery Van Rental", "cash", 18500, "Mayor", "", False, "2027-04-17"),
        ("TX-07", "expense", "Publicity & Print", "Ward 3 Leaflet Printing", "bank", 64000, "Ward Chair", "INV-9102", True, "2027-04-16"),
        ("TX-08", "expense", "Office & Volunteer Meals", "Deputy Mayor Field Desk", "cash", 19000, "Deputy Mayor", "BILL-502", True, "2027-04-17"),
    ]
    for tid_s, ttype, cat, party, meth, amt, post, rcp, hrcp, dt in tx_raw:
        db.add(
            Transaction(
                id=f"{main_tid}:{tid_s}",
                short_id=tid_s,
                tenant_id=main_tid,
                type=ttype,
                category=cat,
                party=party,
                method=meth,
                amount=amt,
                candidate_post=post,
                receipt_id=rcp,
                has_receipt=hrcp,
                date=date.fromisoformat(dt),
            )
        )

    for ad_s, plat, title, post, cost, dt in [
        ("AD-01", "Facebook / Meta", "Kirtipur Drinking Water Manifesto Video (Tagged Paid Ad)", "Mayor", 28000, "2027-04-14"),
        ("AD-02", "Local News Portal (Kirtipur Online)", "Civic Issues Townhall Banner Notice", "Mayor", 18500, "2027-04-16"),
        ("AD-03", "TikTok Nepal", "Ward 3 Youth Heritage Walk Short Clip", "Ward Chair", 12000, "2027-04-18"),
    ]:
        db.add(
            PaidAd(
                id=f"{main_tid}:{ad_s}",
                short_id=ad_s,
                tenant_id=main_tid,
                platform=plat,
                title=title,
                candidate_post=post,
                cost=cost,
                date=date.fromisoformat(dt),
                disclosed=True,
            )
        )

    for ev_s, ten, tne, wc, tid, dt, tm, hc, pstat, etype in [
        ("EVT-01", "Nagaon Civic Listening Circle", "नगाउँ नागरिक संवाद सभा", "W3", "T301", "2027-04-20", "16:00", 140, "Approved (DAO / Local Police)", "Corner Meeting"),
        ("EVT-02", "Panga Water & Drainage Townhall", "पाँगा खानेपानी तथा ढल अन्तरक्रिया", "W5", "T501", "2027-04-22", "15:30", 220, "Approved (Election Office)", "Townhall"),
        ("EVT-03", "Ward 1–2 Door-to-Door Civic Walk", "वडा १–२ घरदैलो अभियान", "W1", "T101", "2027-04-24", "08:00", 24, "Notified (Team ≤ 25)", "Door-to-Door"),
    ]:
        db.add(
            Event(
                id=f"{main_tid}:{ev_s}",
                short_id=ev_s,
                tenant_id=main_tid,
                title_en=ten,
                title_ne=tne,
                ward_code=wc,
                tole_id=tid,
                date=date.fromisoformat(dt),
                time=tm,
                headcount=hc,
                permission_status=pstat,
                type=etype,
            )
        )

    for vsid, name, phone, wc, turf, st, uid, pwipe, lsync in [
        ("VOL-01", "Asha Maharjan", "9841-220-101", "W3", "Turf A", "active", "ACC-VOL", False, "2027-04-19T10:12:00+05:45"),
        ("VOL-02", "Rohan Shrestha", "9841-220-102", "W3", "Turf B", "active", None, False, "2027-04-19T09:45:00+05:45"),
        ("VOL-03", "Saraswati KC", "9851-330-103", "W3", "Turf C", "active", None, False, "2027-04-18T18:10:00+05:45"),
        ("VOL-04", "Bikash Tandukar", "9803-440-104", "W2", "Team B1", "active", None, False, "2027-04-19T08:30:00+05:45"),
        ("VOL-05", "Anil Dangol", "9849-550-105", "W5", "Team E1", "active", None, False, "2027-04-18T17:50:00+05:45"),
        ("VOL-06", "Deepak Lama", "9818-660-106", "W1", "Team A2", "deactivated", None, True, "2027-04-16T14:20:00+05:45"),
    ]:
        db.add(
            Volunteer(
                id=f"{main_tid}:{vsid}",
                short_id=vsid,
                tenant_id=main_tid,
                name=name,
                phone=phone,
                ward_code=wc,
                turf_name=turf,
                status=st,
                user_id=uid,
                device_pending_wipe=pwipe,
                last_sync_at=datetime.fromisoformat(lsync),
            )
        )

    shifts_raw = [
        ("SHF-001", "VOL-01", "ACC-VOL", "W3", "T301", "2027-04-11T08:30:00", "2027-04-11T12:00:00", 210),
        ("SHF-002", "VOL-02", None, "W3", "T302", "2027-04-12T14:00:00", "2027-04-12T17:30:00", 210),
        ("SHF-003", "VOL-04", None, "W2", "T201", "2027-04-13T09:00:00", "2027-04-13T12:30:00", 210),
        ("SHF-004", "VOL-01", "ACC-VOL", "W3", "T301", "2027-04-15T09:00:00", "2027-04-15T12:15:00", 195),
        ("SHF-005", "VOL-05", None, "W5", "T501", "2027-04-16T10:00:00", "2027-04-16T14:00:00", 240),
        ("SHF-006", "VOL-03", None, "W3", "T303", "2027-04-17T14:30:00", "2027-04-17T18:00:00", 210),
        ("SHF-007", "VOL-01", "ACC-VOL", "W3", "T301", "2027-04-18T08:45:00", "2027-04-18T11:45:00", 180),
        ("SHF-008", "VOL-02", None, "W3", "T302", "2027-04-19T08:30:00", None, 0),
        ("SHF-009", "VOL-04", None, "W2", "T202", "2027-04-19T08:15:00", None, 0),
    ]
    for sh_sid, vsid, uid, wc, tid, sat, eat, dur in shifts_raw:
        db.add(
            VolunteerShift(
                id=f"{main_tid}:{sh_sid}",
                short_id=sh_sid,
                tenant_id=main_tid,
                volunteer_id=f"{main_tid}:{vsid}",
                user_id=uid,
                ward_code=wc,
                tole_id=tid,
                started_at=datetime.fromisoformat(sat),
                ended_at=datetime.fromisoformat(eat) if eat else None,
                duration_minutes=dur,
                is_training=False,
            )
        )

    for nsid, msg, ch, rcnt, sat in [
        ("NOT-01", "Reminder: Door-to-door groups strictly max 25 people, 7 AM–7 PM only. Never ask voters whom they support.", "App + SMS", 5, "2027-04-19 07:15"),
        ("NOT-02", "Ward 3 volunteers: Focus on Nagaon Main & Khatri Chhap contested toles today.", "App Push", 5, "2027-04-18 07:30"),
    ]:
        db.add(
            Notice(
                id=f"{main_tid}:{nsid}",
                short_id=nsid,
                tenant_id=main_tid,
                message=msg,
                channel=ch,
                recipients_count=rcnt,
                sent_at=sat,
            )
        )

    for isid, ps_short, wc, sev, title, rby, st, tm in [
        ("INC-01", "PS7", "W5", "high", "Queue congestion & 25-min ballot box seal delay at Panga Ma.Vi.", "Agent (Outside Station)", "open", "11:40"),
        ("INC-02", "PS3", "W2", "medium", "Wheelchair ramp requested at Mangal Campus Booth B", "Agent (Outside Station)", "dispatched", "12:55"),
        ("INC-03", "PS4", "W3", "low", "Party banner spotted 180m from gate; reported to returning officer", "Observer Desk", "resolved", "09:20"),
    ]:
        db.add(
            PollingIncident(
                id=f"{main_tid}:{isid}",
                short_id=isid,
                tenant_id=main_tid,
                station_id=f"{main_tid}:{ps_short}",
                ward_code=wc,
                severity=sev,
                title=title,
                reported_by=rby,
                status=st,
                time=tm,
            )
        )

    db.add(
        DeviceWipe(
            id=f"{main_tid}:WIPE-01",
            short_id="WIPE-01",
            tenant_id=main_tid,
            kind="volunteer_token",
            target="VOL-06 (Deepak Lama)",
            queued_at="2027-04-18 19:05",
            acknowledged_by_devices=[],
        )
    )

    for asid, ulabel, act, rec, tlabel in [
        ("AUD-01", "Campaign Manager", "EXPORT_FINANCE_CSV", "Mayor & Ward Expense Ledger (8 txns, 3 ads)", "2027-04-19 09:40"),
        ("AUD-02", "Ward Coordinator (W3)", "UPDATE_TOLE_RATING", "T301 Nagaon Main → Contested", "2027-04-19 08:50"),
        ("AUD-03", "System Admin", "DEACTIVATE_VOLUNTEER", "VOL-06 Deepak Lama (remote wipe queued)", "2027-04-18 19:05"),
        ("AUD-04", "Volunteer (VOL-01)", "VOTER_LOOKUP_SEARCH", 'Ward 3 offline index query: "Maharjan"', "2027-04-18 10:12"),
    ]:
        db.add(
            AuditLog(
                id=f"{main_tid}:{asid}",
                short_id=asid,
                tenant_id=main_tid,
                user_label=ulabel,
                action=act,
                record=rec,
                time_label=tlabel,
            )
        )

    db.add_all(
        [
            PlatformInvoice(
                id="INV-2084-010",
                tenant_id=main_tid,
                customer_name="Hamro Kirtipur — Ward & Mayoral Campaign",
                plan_name="Municipality Full Slate",
                period="2084 Baisakh",
                amount_npr=14500,
                method="ConnectIPS",
                status="paid",
                issued_date=date(2027, 4, 1),
                paid_date=date(2027, 4, 2),
            ),
            PlatformInvoice(
                id="INV-2084-011",
                tenant_id="CMP-PKR-2084-03",
                customer_name="Pokhara Clean City Mayoral Campaign",
                plan_name="Metropolitan / Sub-Metro Pro",
                period="2084 Baisakh",
                amount_npr=29000,
                method="Bank Transfer",
                status="overdue",
                issued_date=date(2027, 4, 1),
                paid_date=None,
            ),
        ]
    )

    db.commit()
