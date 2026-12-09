const prompt = `Evaluate this interview answer by MEANING vs the approved points (exact wording not required).
Q: Please introduce yourself and briefly explain your professional background and work experience.
Answer: I am an electrician with six years of experience doing hotel electrical installations, wiring, testing and fault finding. I have worked on distribution boards, lighting circuits and socket circuits, always following safety isolation procedures.
Approved: Name, occupation, years of experience, recent employer and main duties, truthfully.
Key points: name and occupation; years of experience; previous employer or workplace; main duties performed; relevant skills or certificates
Flag as incorrect if present: Information contradicting documents.
Return ONLY JSON: {"relevance":0-100,"accuracy":0-100,"completeness":0-100,"professionalKnowledge":0-100,"communication":0-100,"consistency":0-100,"expectedPoints":["max 4 short"],"positiveObservations":["max 3, max 12 words each"],"missingInfo":["max 4, max 12 words each"],"incorrectInfo":["max 3"],"explanation":"max 30 words","suggestion":"max 25 words"}`;
const t0 = Date.now();
try {
  const res = await fetch("http://localhost:11434/api/chat", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "qwen2.5-coder:7b", stream: false, options: { temperature: 0.2, num_predict: 450 },
      messages: [{ role: "system", content: "You are a strict but fair interview evaluator. Output JSON only, no prose." }, { role: "user", content: prompt }] }),
    signal: AbortSignal.timeout(120000),
  });
  const j = await res.json();
  console.log("ms:", Date.now() - t0, "status:", res.status);
  console.log("RAW >>>");
  console.log(j?.message?.content);
  console.log("<<< eval_count:", j?.eval_count, "done:", j?.done_reason);
} catch (e) { console.log("ERROR after", Date.now() - t0, e.message); }
