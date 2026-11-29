# FreightDesk · 해상 운임·항차 비교

포워더가 항만 간 해상 FCL 견적과 일정을 비교하는 GitHub Pages 데모입니다.

## 시연 순서

1. 기본 부산 `KRPUS` → 로스앤젤레스 `USLAX`, `40HC`, 1대 조건에서 총운임 최저와 가장 빠른 도착을 비교합니다.
2. 에이전트에 `직항만 보여줘`라고 요청합니다. 현재 항로·출항 기간·도착 마감은 이어받습니다.
3. 결과에서 견적 근거를 열어 기본운임·할증료·항만비·유효기간과 출처를 확인합니다. 두세 건을 선택하면 비용·도착일을 나란히 볼 수 있습니다.
4. 데이터 관리에서 CSV 양식을 받거나 보유한 CSV를 엽니다. 비교 결과와 제외 사유는 결과 CSV로 내려받을 수 있습니다.

## 데이터 기준

시연 데이터의 선사·운임·항차는 모두 가상이며 일정은 한국 날짜를 기준으로 생성됩니다. 이용자의 CSV에서는 원본 날짜를 유지합니다. 파일은 브라우저 메모리에서 처리하며, 새로고침하면 시연 데이터로 초기화됩니다. 실제 선사 운임·예약 가능 여부는 견적 출처에서 확인합니다.

| 항목 | 입력·판정 기준 |
| --- | --- |
| 항로 | `origin`, `destination`에 5자리 UN/LOCODE를 입력합니다. 같은 항로와 컨테이너 규격만 비교합니다. |
| 일정 | `etd`, `eta`, `cutoff`는 해당 항만의 현지 날짜 `YYYY-MM-DD`입니다. `cutoff`가 비면 반입 마감 미확인으로 표시합니다. |
| 비용 | `base`, `surcharges`, `port_fees`는 컨테이너 1대 기준입니다. 비용이 없으면 `0`, 확인 중이면 빈칸입니다. 다른 통화의 견적은 환산 없이 제외합니다. |
| 범위 | `port_to_port`이고 비용 세 항목이 채워진 경우만 총운임을 계산합니다. `base_only`, `unknown`, 비용 누락 행은 일정 비교에 사용할 수 있습니다. |
| 유효기간 | `valid_from` 및 `valid_to`는 조회일(한국 날짜) 기준이며 양끝 날짜를 포함합니다. `scope=unknown`인 일정 전용 행은 날짜와 비용을 비워 둘 수 있습니다. |
| 직항 | `transshipments=0`이 직항입니다. 추천 직항은 비교 가능한 총운임이 가장 낮은 직항이며, 직항 견적 금액을 확인할 수 없으면 가장 빠른 직항의 일정을 표시합니다. |
| 출처 | `source`를 입력합니다. `source_url`은 필요한 경우 인증정보를 포함하지 않는 HTTPS 주소를 사용합니다. 각 행의 `id`는 고유해야 합니다. |

통합 CSV는 항차와 항차에 적용할 견적을 한 행으로 구성합니다. UTF-8 및 CP949 계열 CSV를 열 수 있습니다. 파일 한도는 5 MB, 5,000행입니다. 견적에서 확인할 수 없는 선복·예약 확정 여부는 산정하지 않습니다.

## 구조와 실행

`gabkeunc-sys/wms-agent`의 브라우저 ES 모듈, 임베딩·LLM Web Worker, 규칙 우선 조건 확정, 업무 도구 호출, 실행 근거 출력 구조를 재사용합니다. 해상 검색 규칙과 견적 비교 엔진은 FreightDesk에 맞춰 구현했습니다.

| 영역 | 구현 |
| --- | --- |
| Input | `js/data.js`의 CSV 검증, `js/agent/rules.js`의 자연어 조건 해석, 검색 폼 |
| Output | `js/agent/query.js`의 항차·견적 비교, `js/ui.js`의 추천·상세·제외 사유 화면 |
| State | `js/app.js`의 데이터 소스, 현재 비교 조건, 항차 선택 상태 및 파일·요청 순서 관리 |
| Failure | 이전 파일 유지, 행 번호 기반 CSV 오류, 필수 조건 확인, 모델 오류와 독립적인 기본 비교 |

빌드 또는 백엔드 없이 저장소 루트의 `index.html`을 배포합니다. 로컬에서는 `python3 -m http.server 8765` 실행 후 `http://localhost:8765`를 엽니다.

기본 폼 및 규칙 기반 요청은 모델 다운로드 없이 실행됩니다. 선택형 E5 문장 유사도 모델과 Qwen3.5-0.8B LLM은 기기에서 실행됩니다. 모델과 런타임에 접근할 때는 네트워크 연결이 필요합니다. LLM은 WebGPU가 필요하며, 모델이 제안한 날짜·항로 등은 폼에서 확인한 뒤 검색합니다. 모델 런타임과 E5 가중치는 기존 `wms-agent` Pages 배포에서 가져옵니다.

항만 사진은 [Downtowngal, Container ship NYK Themis at the Port of Los Angeles](https://commons.wikimedia.org/wiki/File:Container_ship_NYK_Themis_at_the_Port_of_Los_Angeles.jpg)의 축소·WebP 변환본입니다. [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)이 적용됩니다.
