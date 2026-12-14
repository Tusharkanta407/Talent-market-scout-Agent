"""Skill canonicalization and once-per-posting counting."""

from __future__ import annotations

import re
from collections import Counter, defaultdict
from typing import Iterable, Optional

from ..schemas.analysis import SkillStat

# variant (lowercase) -> canonical display name
ALIASES: dict[str, str] = {
    "python": "Python", "python3": "Python", "python 3": "Python",
    "sql": "SQL", "structured query language": "SQL", "t-sql": "T-SQL", "tsql": "T-SQL", "pl/sql": "PL/SQL",
    "postgres": "PostgreSQL", "postgresql": "PostgreSQL", "postgre sql": "PostgreSQL", "psql": "PostgreSQL",
    "mysql": "MySQL", "my sql": "MySQL", "mongodb": "MongoDB", "mongo": "MongoDB", "mongo db": "MongoDB",
    "redis": "Redis", "cassandra": "Cassandra", "dynamodb": "DynamoDB", "elasticsearch": "Elasticsearch",
    "elastic search": "Elasticsearch", "oracle": "Oracle", "sql server": "SQL Server", "mssql": "SQL Server",
    "ms sql": "SQL Server", "snowflake": "Snowflake", "bigquery": "BigQuery", "big query": "BigQuery",
    "redshift": "Redshift", "databricks": "Databricks", "dbt": "dbt",
    "javascript": "JavaScript", "js": "JavaScript", "java script": "JavaScript", "es6": "JavaScript",
    "typescript": "TypeScript", "ts": "TypeScript", "node": "Node.js", "nodejs": "Node.js", "node.js": "Node.js",
    "node js": "Node.js", "react": "React", "reactjs": "React", "react.js": "React", "react js": "React",
    "angular": "Angular", "angularjs": "Angular", "vue": "Vue.js", "vuejs": "Vue.js", "vue.js": "Vue.js",
    "next.js": "Next.js", "nextjs": "Next.js", "html": "HTML", "html5": "HTML", "css": "CSS", "css3": "CSS",
    "java": "Java", "spring": "Spring", "spring boot": "Spring Boot", "springboot": "Spring Boot",
    "go": "Go", "golang": "Go", "rust": "Rust", "c++": "C++", "cpp": "C++", "c#": "C#", "csharp": "C#",
    ".net": ".NET", "net": ".NET", "dotnet": ".NET", ".net core": ".NET", "net core": ".NET", "asp.net": ".NET", "kotlin": "Kotlin", "swift": "Swift", "scala": "Scala",
    "ruby": "Ruby", "ruby on rails": "Ruby on Rails", "rails": "Ruby on Rails", "php": "PHP", "laravel": "Laravel",
    "django": "Django", "flask": "Flask", "fastapi": "FastAPI", "fast api": "FastAPI",
    "rest": "REST APIs", "rest api": "REST APIs", "rest apis": "REST APIs", "restful": "REST APIs",
    "restful api": "REST APIs", "restful apis": "REST APIs", "restful services": "REST APIs", "apis": "REST APIs",
    "graphql": "GraphQL", "grpc": "gRPC", "microservices": "Microservices", "micro services": "Microservices",
    "aws": "AWS", "amazon web services": "AWS", "gcp": "GCP", "google cloud": "GCP",
    "google cloud platform": "GCP", "azure": "Azure", "microsoft azure": "Azure",
    "docker": "Docker", "kubernetes": "Kubernetes", "k8s": "Kubernetes", "terraform": "Terraform",
    "ci/cd": "CI/CD", "cicd": "CI/CD", "ci cd": "CI/CD", "jenkins": "Jenkins", "git": "Git", "github": "Git",
    "gitlab": "Git", "linux": "Linux", "unix": "Linux", "bash": "Shell scripting", "shell scripting": "Shell scripting",
    "kafka": "Kafka", "apache kafka": "Kafka", "rabbitmq": "RabbitMQ", "airflow": "Airflow",
    "apache airflow": "Airflow", "spark": "Spark", "apache spark": "Spark", "pyspark": "PySpark",
    "hadoop": "Hadoop", "hive": "Hive", "etl": "ETL", "elt": "ETL", "data pipelines": "Data pipelines",
    "data warehousing": "Data warehousing", "data modeling": "Data modelling", "data modelling": "Data modelling",
    "excel": "Excel", "ms excel": "Excel", "microsoft excel": "Excel", "advanced excel": "Excel",
    "power bi": "Power BI", "powerbi": "Power BI", "tableau": "Tableau", "looker": "Looker", "qlik": "Qlik",
    "qlikview": "Qlik", "qlik sense": "Qlik", "data visualization": "Data visualisation",
    "data visualisation": "Data visualisation", "statistics": "Statistics", "statistical analysis": "Statistics",
    "a/b testing": "A/B testing", "ab testing": "A/B testing", "r": "R", "r programming": "R", "sas": "SAS",
    "spss": "SPSS", "pandas": "pandas", "numpy": "NumPy", "scikit-learn": "scikit-learn", "sklearn": "scikit-learn",
    "scikit learn": "scikit-learn", "tensorflow": "TensorFlow", "pytorch": "PyTorch", "keras": "Keras",
    "machine learning": "Machine learning", "ml": "Machine learning", "deep learning": "Deep learning",
    "nlp": "NLP", "natural language processing": "NLP", "computer vision": "Computer vision",
    "llm": "LLMs", "llms": "LLMs", "large language models": "LLMs", "generative ai": "Generative AI",
    "genai": "Generative AI", "gen ai": "Generative AI", "langchain": "LangChain",
    "data structures": "Data structures & algorithms", "algorithms": "Data structures & algorithms",
    "dsa": "Data structures & algorithms", "data structures and algorithms": "Data structures & algorithms",
    "system design": "System design", "oop": "OOP", "object oriented programming": "OOP",
    "agile": "Agile", "scrum": "Agile", "jira": "Jira", "selenium": "Selenium", "unit testing": "Testing",
    "testing": "Testing", "autocad": "AutoCAD", "solidworks": "SolidWorks", "matlab": "MATLAB",
    "sap": "SAP", "salesforce": "Salesforce", "figma": "Figma",
    "communication": "Communication", "communication skills": "Communication", "stakeholder management": "Stakeholder management",
    "problem solving": "Problem solving", "problem-solving": "Problem solving", "teamwork": "Teamwork",
    "leadership": "Leadership", "analytical skills": "Analytical thinking", "analytical thinking": "Analytical thinking",
}

SOFT = {"Communication", "Stakeholder management", "Problem solving", "Teamwork", "Leadership", "Analytical thinking"}
INFRA = {
    "AWS", "GCP", "Azure", "Docker", "Kubernetes", "Terraform", "CI/CD", "Jenkins", "Git", "Linux", "Shell scripting",
    "Kafka", "RabbitMQ", "Airflow", "Spark", "PySpark", "Hadoop", "Hive", "Snowflake", "BigQuery", "Redshift",
    "Databricks", "Redis", "Elasticsearch",
}
DOMAIN = {
    "Machine learning", "Deep learning", "NLP", "Computer vision", "LLMs", "Generative AI", "Statistics",
    "A/B testing", "Data modelling", "Data warehousing", "ETL", "Data pipelines", "Data visualisation",
    "System design", "Microservices", "SAP", "Salesforce",
}

_STRIP = re.compile(r"^[\s\-\*\u2022,;:()]+|[\s\-\*\u2022.,;:()]+$")  # keep a leading "." (.NET)


def canonical(skill: str) -> Optional[str]:
    if not skill:
        return None
    s = _STRIP.sub("", skill).strip()
    if not s or len(s) > 40:
        return None
    key = re.sub(r"\s+", " ", s.lower())
    if key in ALIASES:
        return ALIASES[key]
    if key.endswith("s") and key[:-1] in ALIASES:
        return ALIASES[key[:-1]]
    if len(key) <= 1:
        return None
    # Unknown skill: keep the posting's own spelling but normalize case for merging.
    return s if (s.isupper() and len(s) <= 6) else s[:1].upper() + s[1:]


def category(skill: str) -> str:
    if skill in SOFT:
        return "Soft"
    if skill in INFRA:
        return "Infrastructure"
    if skill in DOMAIN:
        return "Domain"
    return "Core"


# Keyword fallback when LLM extraction fails. Ambiguous short tokens (R, Go, C) are skipped.
_KEYWORD_SKIP = {"r", "go", "ts", "js", "ml", "apis", "rest", "node", "spring", "testing", "oracle", "git"}
_KEYWORDS = sorted({k for k in ALIASES if k not in _KEYWORD_SKIP and len(k) > 2}, key=len, reverse=True)
_KEYWORD_RX = re.compile(r"(?<![A-Za-z0-9])(" + "|".join(re.escape(k) for k in _KEYWORDS) + r")(?![A-Za-z0-9])", re.I)


def keyword_skills(text: str) -> list[str]:
    found: list[str] = []
    for m in _KEYWORD_RX.finditer(text or ""):
        c = ALIASES.get(m.group(1).lower())
        if c and c not in found:
            found.append(c)
    return found


def count_skills(per_posting: dict[str, Iterable[str]], base: int, top_n: int = 15) -> list[SkillStat]:
    """Each skill counted at most once per posting, after alias and case-insensitive merging."""
    ids_by_key: dict[str, list[str]] = defaultdict(list)
    spellings: dict[str, Counter[str]] = defaultdict(Counter)
    for pid, skills in per_posting.items():
        seen: set[str] = set()
        for raw in skills:
            c = canonical(raw)
            if not c:
                continue
            key = c.lower()
            spellings[key][c] += 1
            if key not in seen:
                seen.add(key)
                ids_by_key[key].append(pid)
    stats = []
    for key, ids in ids_by_key.items():
        name = spellings[key].most_common(1)[0][0]
        stats.append(SkillStat(skill=name, count=len(ids), share=round(len(ids) / base, 4) if base else 0.0,
                               category=category(name), posting_ids=ids))
    stats.sort(key=lambda x: (-x.count, x.skill))
    return stats[:top_n]
