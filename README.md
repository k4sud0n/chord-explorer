# Chord Explorer

코드 진행 구조적 유사도 기반 음악 레퍼런스 추천 시스템.

## 기술 스택

- **Backend**: Python 3.11 + FastAPI + SQLite + NetworkX
- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS
- **알고리즘**: Bigram Jaccard 유사도 · Louvain 커뮤니티 탐지 · Betweenness Centrality

## 빠른 시작 (로컬)

### 1. 백엔드 설정

```bash
cd backend
python -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate
pip install -r requirements.txt

# 데이터 파이프라인 실행 (최초 1회)
python pipeline/run_all.py
```

### 2. 백엔드 서버 실행

```bash
uvicorn app.main:app --reload --port 8000
```

API 문서: http://localhost:8000/docs

### 3. 프론트엔드 설정

```bash
cd frontend
npm install
npm run dev
```

앱: http://localhost:5173

---

## Docker로 실행

```bash
docker-compose up --build
```

- 프론트엔드: http://localhost:5173
- 백엔드 API: http://localhost:8000

---

## 데이터 파이프라인

```
01_download.py    샘플 데이터 생성 (또는 McGill Billboard 다운로드)
02_parse_chords.py  salami_chords.txt 파싱
03_normalize.py   키 정규화 (0~11 반음 인터벌)
04_similarity.py  Bigram Jaccard 유사도 행렬 계산
05_build_graph.py  NetworkX 그래프 + Louvain + Centrality → SQLite + graph.json
```

### McGill Billboard 실제 데이터 사용

McGill Billboard 데이터를 `backend/data/raw/` 에 배치하거나,
`backend/pipeline/01_download.py` 에서 실제 다운로드 URL을 설정하세요.

공식 데이터셋: https://ddmal.music.mcgill.ca/research/The_McGill_Billboard_Project_(Chord_Analysis_Dataset)/

폴더 구조:
```
data/raw/
  0001/
    salami_chords.txt
    metadata.json
  0002/
    ...
```

---

## API 엔드포인트

| Method | URL | 설명 |
|--------|-----|------|
| GET | `/api/songs?q={query}` | 곡 검색 |
| GET | `/api/songs/{id}` | 곡 상세 |
| GET | `/api/songs/{id}/similar` | 유사 곡 추천 |
| GET | `/api/songs/{id}/bridge` | 브릿지 곡 (필터버블 탈출) |
| POST | `/api/analyze` | 코드 진행 직접 입력 분석 |
| GET | `/api/graph` | 시각화용 그래프 데이터 |

---

## 알고리즘 설명

### 키 정규화

```
C장조의 Am → interval 9 → "9:min"
G장조의 Am → interval 2 → "2:min"
→ 다른 조성이지만 같은 구조이므로 같은 Bigram 생성
```

### Bigram Jaccard 유사도

```
곡 A: [C, G, Am, F] → Bigrams: {(C,G), (G,Am), (Am,F)}
곡 B: [C, Am, F, G] → Bigrams: {(C,Am), (Am,F), (F,G)}
공유: {(Am,F)} → Jaccard = 1/5 = 0.2
```

### Louvain + Betweenness Centrality

- **Louvain**: 유사도 그래프에서 자동으로 음악적 커뮤니티(클러스터) 탐지
- **Betweenness Centrality**: 커뮤니티 간 최단경로에 자주 등장하는 "브릿지 곡" 식별
- 브릿지 곡 = 필터버블 탈출 경로 제공
