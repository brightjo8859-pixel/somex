// /api/convert.js
// 사진 + 화가 + 기법을 받아서 실제 이미지를 변환합니다.
// 비용이 발생하는 유일한 지점이므로, 쿠키 기반으로 하루 5회까지만 허용합니다.

const DAILY_LIMIT = 5;

// ── 화가 3명 베이스 묘사 ──
const ARTIST_BASE = {
  gimwhanki: '김환기 화가 특유의 점과 면 분할, 푸른빛이 어우러진 색감, 고요하고 사색적인 분위기',
  leejs: '이중섭 화가 특유의 거칠고 빠른 선, 단순화되고 둥글둥글한 형태. 색조는 어둡고 강렬하게, 짙은 흑갈색과 그을린 듯한 진한 황토색, 강한 명암 대비',
  parksg: '박수근 화가 특유의 두텁고 거친 화강암 같은 마티에르 질감. 색조는 밝고 따스하게, 우윳빛이 도는 흰색과 옅은 살구색, 부드럽고 은은한 명암. 배경은 거칠게 부서진 화강암 표면처럼, 균열과 입자감이 느껴지도록',
};

// 화가별로 배경에 절대 넣지 말아야 할 소재 안내 (트레이드마크 소재가 시선을 분산시키는 문제 방지)
const ARTIST_NEGATIVE = {
  gimwhanki: '',
  leejs: ' 배경에는 동물이나 사람 같은 구체적인 사물을 넣지 말고, 단순한 면이나 질감만으로 마무리해줘.',
  parksg: ' 배경에는 사람이나 사물 같은 구체적인 형태를 넣지 말고, 거친 마티에르 질감으로만 마무리해줘.',
};

// ── 기법 6종 ──
const TECHNIQUE_PROMPTS = {
  pen: '펜화/잉크 기법으로, 얇고 정교한 선으로 형태를 그리고, 음영은 가는 선을 겹쳐 표현해줘. 색은 최소화하고 흑백 또는 짙은 색조만 사용해줘.',
  pointillism: '점묘화 기법으로, 작은 점들이 모여 형태를 이루는, 촘촘하고 섬세한 점의 질감으로 표현해줘.',
  watercolor: '수채화 기법으로, 물에 번지듯 부드럽게 퍼지는 채색, 가벼운 붓터치, 종이의 질감이 느껴지게 표현해줘.',
  oil: '두꺼운 유화 붓터치 기법으로, 붓자국이 두텁고 또렷하게 남도록, 형태를 세밀하게 그리지 말고 크고 거친 붓질로 뭉개듯 표현해줘. 얼굴의 디테일보다 표정과 분위기가 느껴지도록 단순화해줘.',
  pastel: '파스텔화 기법으로, 뽀송하고 부드럽게 번지는 파스텔 특유의 질감, 경계가 살짝 흐려지는 표현을 사용해줘.',
  inkwash: '동양화 수묵 담채 기법으로, 먹이 번지듯 퍼지는 농담 표현, 가는 붓선과 여백의 미를 살려서 그려줘. 색은 옅은 먹색과 한두 가지 은은한 색조만 사용해줘.',
};

const VALID_ARTISTS = Object.keys(ARTIST_BASE);
const VALID_TECHNIQUES = Object.keys(TECHNIQUE_PROMPTS);

function getCookie(req, name) {
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function todayString() {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'POST만 허용됩니다.' });
  }

  // --- 하루 사용량 체크 (쿠키 기반) ---
  const today = todayString();
  const usageCookie = getCookie(req, 'somex_usage'); // 형식: "YYYY-M-D:count"
  let usedToday = 0;

  if (usageCookie) {
    const [cookieDate, cookieCount] = usageCookie.split(':');
    if (cookieDate === today) {
      usedToday = parseInt(cookieCount, 10) || 0;
    }
  }

  if (usedToday >= DAILY_LIMIT) {
    return res.status(429).json({
      error: `오늘은 변환을 ${DAILY_LIMIT}번 모두 사용했어요. 내일 다시 시도해주세요.`,
    });
  }

  const { imageBase64, artistKey, techniqueKey, emotionSummary } = req.body || {};

  if (!imageBase64 || !artistKey || !techniqueKey) {
    return res.status(400).json({ error: '사진, 화가, 기법을 모두 선택해주세요.' });
  }

  if (!VALID_ARTISTS.includes(artistKey)) {
    return res.status(400).json({ error: '올바르지 않은 화가입니다.' });
  }
  if (!VALID_TECHNIQUES.includes(techniqueKey)) {
    return res.status(400).json({ error: '올바르지 않은 기법입니다.' });
  }

  const artistBase = ARTIST_BASE[artistKey];
  const artistNegative = ARTIST_NEGATIVE[artistKey];
  const techniqueDesc = TECHNIQUE_PROMPTS[techniqueKey];

  // 감정 요약 문구가 있으면 프롬프트에 살짝 반영 (분위기 조정용, 과하지 않게)
  const emotionHint = emotionSummary
    ? ` 이 그림에는 "${emotionSummary}"라는 마음이 잔잔하게 느껴지도록 분위기를 더해줘.`
    : '';

  const prompt = `이 사진 속 인물을 ${artistBase}를 베이스로, ${techniqueDesc} 얼굴의 주요 특징(눈, 코, 입의 위치와 형태)은 알아볼 수 있게 유지하고, 인물의 표정과 자세는 그대로 유지해줘.${artistNegative}${emotionHint} 정사각형 비율로 마무리해줘.`;

  try {
    // base64 데이터에서 헤더 제거 (data:image/jpeg;base64,... 형식 대응)
    const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');

    const response = await fetch('https://api.openai.com/v1/images/edits', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: (() => {
        const form = new FormData();
        const buffer = Buffer.from(base64Data, 'base64');
        form.append('image', new Blob([buffer], { type: 'image/png' }), 'input.png');
        form.append('prompt', prompt);
        form.append('model', 'gpt-image-1');
        form.append('size', '1024x1024');
        return form;
      })(),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('OpenAI image API error:', errText);
      return res.status(502).json({ error: '이미지 변환에 실패했습니다. 잠시 후 다시 시도해주세요.' });
    }

    const data = await response.json();
    const resultBase64 = data.data?.[0]?.b64_json;

    if (!resultBase64) {
      return res.status(502).json({ error: '이미지 결과를 받지 못했습니다.' });
    }

    // 사용량 쿠키 갱신
    const newCount = usedToday + 1;
    res.setHeader(
      'Set-Cookie',
      `somex_usage=${today}:${newCount}; Max-Age=86400; Path=/; HttpOnly; SameSite=Strict`
    );

    return res.status(200).json({
      image: `data:image/png;base64,${resultBase64}`,
      remaining: DAILY_LIMIT - newCount,
    });
  } catch (err) {
    console.error('convert error:', err);
    return res.status(500).json({ error: '서버 오류가 발생했습니다.' });
  }
}
