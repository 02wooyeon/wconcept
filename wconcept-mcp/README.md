# W컨셉 패션 추천 API (GPT Actions용)

로컬 MCP 서버 로직을 재사용한 공개 HTTP API입니다. Claude Desktop 전용이 아니라
ChatGPT 커스텀 GPT의 Actions에서 호출할 수 있도록 만들어졌습니다.

## 엔드포인트

- `GET /search?keyword=브이넥+니트&limit=5` — 키워드 검색
- `GET /product?url=https://www.wconcept.co.kr/Product/308601796` — 특정 상품 조회
- `GET /health` — 서버 상태 확인

## 로컬 테스트

```bash
npm install
npm run build
export ADPICK_API_KEY="본인의API키"   # Windows PowerShell: $env:ADPICK_API_KEY="..."
npm start
```

브라우저나 curl로 확인:
```bash
curl "http://localhost:3000/search?keyword=니트&limit=3"
```

## 배포 (필수 — GPT는 로컬 서버를 호출 못 함)

ChatGPT Actions는 **인터넷에 공개된 HTTPS 주소**만 호출할 수 있습니다.
아래 중 하나를 추천합니다 (모두 무료 티어 있음):

### Render.com (추천 — 가장 간단함)
1. https://render.com 가입 (GitHub 계정으로 로그인 가능)
2. 이 프로젝트를 GitHub 저장소에 올리기
3. Render 대시보드 → "New +" → "Web Service" → 방금 만든 저장소 선택
4. Build Command: `npm install && npm run build`
5. Start Command: `npm start`
6. Environment → Environment Variables에 `ADPICK_API_KEY` 추가
7. 배포 완료되면 `https://your-app.onrender.com` 같은 주소가 발급됨

### Railway.app (대안)
1. https://railway.app 가입
2. "New Project" → "Deploy from GitHub repo"
3. Variables 탭에서 `ADPICK_API_KEY` 추가
4. 배포 후 발급된 도메인 확인

## GPT 연결

1. https://chatgpt.com/gpts/editor 에서 "Create a GPT"
2. Configure 탭 → 맨 아래 "Create new action"
3. `openapi.yaml` 파일 내용을 붙여넣되, `servers.url`을 배포된 실제 주소로 교체
4. Instructions(지침)에 반드시 아래 문구 포함 (제휴 링크 투명성 정책 준수):
   ```
   이 GPT는 상품 추천 시 애드픽 제휴 링크(affiliateLink)를 포함합니다.
   사용자에게 구매 링크를 안내할 때 "제휴 링크를 통한 구매 시 일정 수수료를
   받을 수 있습니다"라고 밝히세요.
   ```
5. 이미지 표시: `imageUrl` 값을 마크다운 이미지 문법 `![상품명](imageUrl)`로
   응답에 포함하도록 Instructions에 명시하면 GPT가 이미지를 렌더링합니다.
   (단, W컨셉 CDN이 핫링크를 막을 수 있어 실제로 확인 필요 — 안 뜨면
   추후 이미지 프록시 엔드포인트 추가 고려)

## 주의사항

- `display-api-key`는 W컨셉이 자사 웹페이지 JS 번들에 공개적으로 노출하는 값을
  그대로 사용한 것입니다. W컨셉이 이 키를 로테이션하면 브라우저 개발자도구로
  최신 값을 다시 확인해 코드에 반영해야 합니다.
- 이 API를 공개 배포하면 ADPICK_API_KEY가 서버 코드에는 없지만, 누구나
  `/search`, `/product`를 호출해서 여러분의 애드픽 계정으로 딥링크를 생성할 수
  있게 됩니다. 악용(과도한 트래픽) 방지를 위해 추후 rate limiting 추가를
  권장합니다.
