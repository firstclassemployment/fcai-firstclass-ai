import re, pathlib

src = pathlib.Path(r"D:\AI-Development\FCAI\apps\web\prisma\schema.prisma").read_text(encoding="utf-8")

LONG_FIELDS = {
    # long/free-text fields that must be TEXT (not VARCHAR) on MySQL
    "description", "instructions", "procedures", "requiredDocuments", "interviewRequirements",
    "interviewInstructions", "eligibility", "commonQuestions", "topics", "responsibilities",
    "requiredExperience", "requiredQualifications", "requiredSkills", "employmentConditions",
    "notes", "address", "workExperience", "previousEmployment", "currentEmployment", "skills",
    "qualifications", "expectedAnswer", "alternativeAnswers", "evaluationCriteria",
    "followUpQuestions", "mainAnswer", "requiredInfo", "incorrectInfo", "criteria",
    "referenceDocs", "answerText", "questionText", "expectedPoints", "positiveObservations",
    "missingInfo", "explanation", "suggestion", "summary", "strengths", "improvements",
    "staffRemarks", "details", "value", "configJson", "text", "visaCategories", "message",
}

lines = src.splitlines()
out = []
current_model = None
for line in lines:
    stripped = line.strip()
    if stripped.startswith("provider = \"sqlite\""):
        out.append('  provider = "mysql"')
        continue
    m_model = re.match(r"model\s+(\w+)", stripped)
    if m_model:
        current_model = m_model.group(1)
        out.append(line)
        continue
    if stripped == "}":
        current_model = None
        out.append(line)
        continue
    m = re.match(r"^(\s*)([A-Za-z_][A-Za-z0-9_]*)\s+(String\??)(\s+.*)?$", line)
    if m and current_model and m.group(2) in LONG_FIELDS:
        indent, name, typ = m.group(1), m.group(2), m.group(3)
        # Question.text and any long field get TEXT; skip if already has @db or is id/unique (long set excludes those)
        if "@db." not in line:
            line = f"{indent}{name} {typ} @db.Text"
    out.append(line)

header = """// FCAI Prisma schema — HOSTINGER BUSINESS WEB HOSTING (MySQL) variant.
// Use this file when deploying to Hostinger Business Web Hosting:
//   npx prisma generate --schema=prisma/schema.mysql.prisma
//   npx prisma db push   --schema=prisma/schema.mysql.prisma
//   DATABASE_URL="mysql://USER:PASSWORD@HOST:3306/DATABASE"   (from hPanel > Databases > MySQL)
// Long text fields are annotated @db.Text (MySQL VARCHAR limits). IDs/uniques stay VARCHAR(191).
// The default prisma/schema.prisma (SQLite/Postgres) remains for local dev and VPS/Docker deployments.
"""
text = header + "\n".join(out) + "\n"
pathlib.Path(r"D:\AI-Development\FCAI\apps\web\prisma\schema.mysql.prisma").write_text(text, encoding="utf-8")
print("written schema.mysql.prisma, lines:", len(out))
print("Text fields:", text.count("@db.Text"))
