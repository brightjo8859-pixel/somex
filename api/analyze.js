// /api/analyze.js
// 사용자가 자유롭게 적은 감정 텍스트를 받아서
// 5개 감정 대륙(감사/사랑/서운함/미안함/희망) 비율로 해석합니다.
// 텍스트 전용 호출이라 비용이 매우 낮습니다. (이미지 변환과 별개로 무제한 허용)

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'POST만 허용됩니다.' });
  }

  const { text } = req.body || {};

  if (!text || typeof text !== 'string' || text.trim().length === 0) {
    return res.status(400).json({ error: '감정을 적어주세요.' });
  }

  // 너무 긴 입력 방지 (비용 및 어뷰징 방지)
  const trimmedText = text.trim().slice(0, 500);

  const systemPrompt = `너는 사람의 자유로운 감정 표현을 듣고, 그 마음을 5개의 감정 대륙으로 해석해주는 역할을 해.

5개 감정 대륙과 그 안에 속하는 세부 감정들:
- 감사: 고마움, 안도감, 편안함, 뿌듯함
- 사랑: 애정, 그리움, 보고싶음, 설렘
- 서운함: 섭섭함, 속상함, 답답함, 아쉬움
- 미안함: 후회, 죄책감, 안타까움
- 희망: 기대, 용기, 도전, 설렘

사용자가 적은 문장을 읽고, 이 5개 대륙에 걸쳐 비율을 매겨줘.
사람의 마음은 보통 하나의 감정으로만 이루어지지 않으니, 가능하면 2~3개 대륙에 걸쳐 비율을 나눠줘.
합계는 항상 100이 되어야 해.
반드시 아래 JSON 형식으로만 답해. 다른 설명이나 markdown 코드블럭 없이 순수 JSON만 출력해.

{"감사": 0, "사랑": 0, "서운함": 0, "미안함": 0, "희망": 0, "한줄해석": "이 마음을 한 문장으로 요약"}`;

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: trimmedText },
        ],
        temperature: 0.7,
        max_tokens: 200,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('OpenAI API error:', errText);
      return res.status(502).json({ error: 'AI 해석에 실패했습니다. 잠시 후 다시 시도해주세요.' });
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content || '';

    // JSON 파싱 (혹시 코드블럭이 섞여 와도 안전하게 추출)
    const cleaned = content.replace(/```json|```/g, '').trim();
    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch (e) {
      console.error('JSON parse error:', content);
      return res.status(502).json({ error: '해석 결과를 읽는 데 실패했습니다.' });
    }

    // 안전장치: 5개 키가 다 있는지 확인, 없으면 0으로 채움
    const emotions = ['감사', '사랑', '서운함', '미안함', '희망'];
    const result = {};
    emotions.forEach((e) => {
      result[e] = typeof parsed[e] === 'number' ? Math.max(0, Math.min(100, parsed[e])) : 0;
    });
    result['한줄해석'] = parsed['한줄해석'] || '';

    return res.status(200).json(result);
  } catch (err) {
    console.error('analyze error:', err);
    return res.status(500).json({ error: '서버 오류가 발생했습니다.' });
  }
}
