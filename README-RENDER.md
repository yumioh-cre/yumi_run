# Render 배포 안내

이 파일 묶음은 Python Web Service용입니다. 기존 docs 폴더와 별도로 저장소 루트에 파일을 올립니다.

- Build Command: `pip install -r requirements.txt`
- Start Command: `gunicorn server:app --bind 0.0.0.0:$PORT --workers 1 --threads 4 --timeout 300`
- Python 3.12 이상 사용
- 환경 변수 GARMIN_PERSONAL_API_KEY에 Garmin 개인 API 키를 입력합니다.
- 대시보드 주소는 Render가 제공하는 onrender.com 주소입니다.

동기화 버튼은 서버에서 Garmin 데이터를 가져옵니다. 동기화 버튼은 공개되어 있어 방문자도 실행할 수 있습니다. 연속 호출은 30초 동안 기존 결과를 반환합니다. 본인만 실행해야 한다면 별도 로그인 기능이 필요합니다.

기본 파일 저장은 Render 재시작 및 재배포 후 사라질 수 있습니다. 영구 디스크를 사용한다면 DASHBOARD_DATA_DIR을 디스크 마운트 경로 아래로 지정합니다. 영구 저장소가 없다면 재시작 후 다시 동기화해야 합니다. 대회 일정의 초기값은 initial-dashboard.json의 races입니다.

실제 Garmin 계정 연결은 배포 환경에서 확인해야 합니다.
