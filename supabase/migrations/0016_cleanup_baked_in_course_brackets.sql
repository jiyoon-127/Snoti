-- 예전 코드는 "[과목명] 과제명" 형태를 schedule_blocks.title에 미리 구워서 저장했다. 지금은
-- 화면에 보여줄 때마다 courses.name을 조인해서 그때그때 [과목명]을 새로 만들기 때문에(scheduleBlockDisplayTitle),
-- title 컬럼에 그 시절 구워둔 브라켓이 남아있으면 화면에서 브라켓이 겹쳐 보인다
-- (예: "[지성과 문명 강독: 사회] [지성과 문명 강독: 사회] 기말과제"). 남아있는 study 블록의
-- 선행 브라켓(하나든 여러 개든)을 전부 벗겨내서 순수 제목만 남긴다.
update public.schedule_blocks
set title = regexp_replace(title, '^(\[[^\]]+\]\s*)+', '')
where tone = 'study'
  and title ~ '^\[[^\]]+\]\s*'
  and length(regexp_replace(title, '^(\[[^\]]+\]\s*)+', '')) > 0;
