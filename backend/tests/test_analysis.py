from app.analysis import confidence as conf
from app.analysis.aggregate import AnalysisContext, build_analysis
from app.analysis.salary import normalize_posting_salary, parse_salary_text
from app.analysis.skills import canonical, count_skills
from app.schemas.job import JobPosting
from app.sources import adzuna
from app.sources.dedupe import dedupe

from .conftest import make_postings


def test_parse_salary_text_formats():
    assert parse_salary_text("₹8L–₹12L a year") == (800000, 1200000, "INR", "year")
    assert parse_salary_text("8-12 LPA") == (800000, 1200000, "INR", "year")
    assert parse_salary_text("₹25,000–₹35,000 a month") == (25000, 35000, "INR", "month")
    assert parse_salary_text("$40–$50 an hour") == (40, 50, "USD", "hour")
    assert parse_salary_text("$120K–$150K a year") == (120000, 150000, "USD", "year")
    assert parse_salary_text("₹ 6,00,000 - 9,00,000 P.A.") == (600000, 900000, "INR", "year")
    assert parse_salary_text("Competitive salary") is None


def test_hourly_is_annualized_and_converted():
    p = JobPosting(job_id="x", title="t", salary_min=40, salary_max=50, salary_currency="USD", salary_period="hour")
    pt, _ = normalize_posting_salary(p, "USD", "USD")
    assert (pt.annual_min, pt.annual_max) == (83200, 104000)
    inr, _ = normalize_posting_salary(p, "INR", "INR")
    assert inr.annual_min > 5_000_000 and "converted USD->INR" in inr.notes


def test_missing_period_is_inferred_and_noted():
    p = JobPosting(job_id="x", title="t", salary_min=30000, salary_max=40000, salary_currency="INR")
    pt, _ = normalize_posting_salary(p, "INR", "INR")
    assert pt.annual_min == 360000 and any("period inferred" in n for n in pt.notes)


def test_implausible_salary_rejected():
    p = JobPosting(job_id="x", title="t", salary_min=5, salary_max=6, salary_currency="INR", salary_period="year")
    pt, reason = normalize_posting_salary(p, "INR", "INR")
    assert pt is None and reason == "implausible amount"


def test_adzuna_predicted_salary_is_discarded():
    raw = {"id": "1", "title": "Data Analyst", "salary_min": 500000, "salary_max": 700000, "salary_is_predicted": "1",
           "company": {"display_name": "A"}, "location": {"display_name": "Bangalore", "area": ["India", "KA", "Bangalore"]}}
    p = adzuna.normalize(raw, "in")
    assert p.salary_min is None and not p.has_salary


def test_skill_aliases_counted_once_per_posting():
    assert canonical("Postgres") == canonical("PostgreSQL") == "PostgreSQL"
    stats = count_skills({"a": ["Postgres", "PostgreSQL", "python"], "b": ["Python 3", "postgres"],
                          "c": ["Software Development", "software development"]}, base=3)
    by = {s.skill: s.count for s in stats}
    assert by["PostgreSQL"] == 2 and by["Python"] == 2 and by["Software Development"] == 1


def test_cross_source_dedupe_merges_sources_and_salary():
    a = JobPosting(job_id="adzuna:1", title="Data Analyst", company="Acme Pvt Ltd", city="Bengaluru", sources=["adzuna"])
    b = JobPosting(job_id="serpapi:9", title="Data Analyst (Hybrid)", company="ACME", city="Bangalore", sources=["serpapi"],
                   salary_min=800000, salary_max=900000, salary_currency="INR", salary_period="year")
    unique, removed = dedupe([a, b])
    assert removed == 1 and len(unique) == 1
    assert unique[0].sources == ["adzuna", "serpapi"] and unique[0].salary_min == 800000


def test_confidence_thresholds():
    assert conf.volume(50)[0] == "High" and conf.volume(20)[0] == "Medium" and conf.volume(19)[0] == "Low"
    assert conf.skill(60, 0.35)[0] == "High" and conf.skill(30, 0.25)[0] == "Medium" and conf.skill(30, 0.1)[0] == "Low"
    assert conf.salary(30, 0.3)[0] == "High" and conf.salary(12, 0.1)[0] == "Medium" and conf.salary(3, 0.5)[0] == "Low"


def test_build_analysis_facts_trace_to_postings():
    postings = make_postings(60, "adzuna")
    a = build_analysis(postings, [], AnalysisContext("INR", "INR", ["Data Analyst"]))
    assert a.analysed_count == 60
    assert a.compensation["disclosed"] == 20 and a.compensation["p25"] <= a.compensation["median"] <= a.compensation["p75"]
    ids = {p.job_id for p in postings}
    for f in a.facts:
        assert set(f.posting_ids) <= ids
        assert f.evidence_count <= f.base_count or f.dimension == "coverage"
    assert any(f.fact_id == "comp_range" for f in a.facts)


def test_thin_salary_gives_no_range_fact():
    postings = make_postings(10, "adzuna", salary_every=100)  # only posting 0 discloses
    a = build_analysis(postings, [], AnalysisContext("INR", "INR", ["Data Analyst"]))
    assert not any(f.fact_id == "comp_range" for f in a.facts)
    assert any("Thin sample" in w for w in a.warnings)
