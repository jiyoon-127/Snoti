/**
 * Snoti 베타 중간 설문 — "왜 안 쓰게 됐나, 어디서부터 막혔나"
 *
 * 사용법
 * 1. https://script.google.com 에서 [새 프로젝트]를 만든다.
 * 2. 이 파일 내용을 전부 붙여 넣고 저장한다.
 * 3. 위쪽 함수 목록에서 createSnotiUsageSurvey 를 고르고 [실행]을 누른다.
 * 4. 처음 한 번은 구글 권한 허용 창이 뜬다 → 본인 계정으로 허용.
 * 5. 아래 [실행 로그]에 응답 링크와 편집 링크가 나온다. 구글 드라이브에도 폼이 생긴다.
 *
 * 흐름
 * 동의 → 참가자 코드·사용 정도·"어디까지 해 봤나" → (고른 단계에 맞는 '멈춘 이유' 페이지)
 * → 공통 페이지(전체 이유·다시 쓰게 할 것) → 제출
 * "지금도 꾸준히 쓴다"를 고르면 '불편했던 점' 페이지로 가서 바로 제출한다.
 */
function createSnotiUsageSurvey() {
  const form = FormApp.create('Snoti 사용 경험 설문 (베타 중간)');
  form
    .setDescription(
      'Snoti 베타에 참여해 주셔서 감사합니다. 앱을 많이 쓰지 않으셨어도 괜찮습니다. ' +
        '오히려 어디서 멈췄는지, 왜 안 쓰게 됐는지가 가장 도움이 됩니다.\n\n' +
        '- 소요 시간은 약 3분입니다.\n' +
        '- 평가받는 것은 여러분이 아니라 앱입니다. 솔직하게 답해 주십시오.\n' +
        '- 문의: 융합인재학부 김지윤 (jiyoon__127@kaist.ac.kr, 010-9295-6015)'
    )
    .setProgressBar(true)
    .setAllowResponseEdits(false)
    .setConfirmationMessage('응답해 주셔서 감사합니다. 알려 주신 내용으로 Snoti를 더 쉽게 고치겠습니다.');

  // ───────── 1페이지: 동의 ─────────
  const consentItem = form
    .addMultipleChoiceItem()
    .setTitle('동의')
    .setHelpText(
      '연구 목적: 베타 참가자가 Snoti를 어디서, 왜 쓰지 않게 됐는지 파악해 앱을 쉽게 고치기 위함입니다.\n' +
        '수집 정보: 참가자 코드, 앱 사용 정도, 어려웠던 단계와 이유, 의견. 이름과 연락처는 수집하지 않습니다.\n' +
        '이용 및 보관: 연구 분석에만 사용하며 2026년 12월 31일까지 보관한 뒤 영구 삭제합니다.\n' +
        '자발적 참여: 언제든 중단할 수 있고 불이익이 없습니다.\n\n' +
        '위 내용을 읽고 이해했으며, 개인정보 수집·이용에 동의하고 자발적으로 참여합니다.'
    )
    .setRequired(true);
  consentItem.setChoices([
    consentItem.createChoice('동의합니다', FormApp.PageNavigationType.CONTINUE),
    consentItem.createChoice('동의하지 않습니다 (여기서 종료됩니다)', FormApp.PageNavigationType.SUBMIT),
  ]);

  // ───────── 2페이지: 사용 정도 · 어디까지 해 봤나 ─────────
  form.addPageBreakItem().setTitle('Snoti 사용 정도');

  form
    .addTextItem()
    .setTitle('참가자 코드')
    .setHelpText('사전 설문 때 받은 코드를 입력해 주십시오. (예: 07)')
    .setRequired(true);

  form
    .addMultipleChoiceItem()
    .setTitle('지난 1주일 동안 Snoti를 연 날은 며칠입니까?')
    .setChoiceValues(['0일', '1~2일', '3~4일', '5일 이상'])
    .setRequired(true);

  const stageItem = form
    .addMultipleChoiceItem()
    .setTitle('Snoti를 어디까지 해 보셨습니까? 가장 가까운 것 하나를 골라 주십시오.')
    .setHelpText('고른 답에 따라 다음 질문이 달라집니다.')
    .setRequired(true);

  // 단계별 "멈춘 이유" 페이지. 각 페이지가 끝나면 공통 페이지로 간다(아래 setGoToPage).
  const reasonPage = (title, help, reasons) => {
    const page = form.addPageBreakItem().setTitle(title).setHelpText(help);
    form
      .addCheckboxItem()
      .setTitle('해당하는 이유를 모두 골라 주십시오.')
      .setChoiceValues(reasons)
      .showOtherOption(true)
      .setRequired(true);
    form
      .addParagraphTextItem()
      .setTitle('그 단계에서 가장 크게 막힌 점을 한두 줄로 적어 주십시오. (선택)');
    return page;
  };

  const pageNotOpened = reasonPage(
    '앱을 열어 보지 않은 이유',
    'Snoti 주소를 열어 보거나 홈 화면에 추가하지 않은 이유를 알려 주십시오.',
    [
      '안내를 받고 잊어버렸다',
      '바빠서 시간이 없었다',
      '홈 화면에 추가(설치)하는 방법을 몰랐다',
      '지금 쓰는 방법(캘린더·메모 등)으로 충분하다고 느꼈다',
      '어떤 앱인지, 나에게 왜 필요한지 잘 와닿지 않았다',
      '개인정보나 데이터 전송이 걱정됐다',
    ]
  );

  const pageSignup = reasonPage(
    '가입에서 멈춘 이유',
    '앱을 열었지만 가입·로그인을 마치지 않은 이유를 알려 주십시오.',
    [
      '이메일 인증 메일이 오지 않거나 인증이 어려웠다',
      '구글 로그인이 잘 되지 않았다',
      'iPhone 홈 화면 앱에서 로그인이 안 됐다 (Safari에서 로그인한 것이 이어지지 않음)',
      '가입 중 오류가 났다',
      '개인정보 동의 내용이 부담스러웠다',
      '가입 과정이 귀찮았다',
      '열어 보고 나에게 필요 없다고 느꼈다',
    ]
  );

  const pageSemester = reasonPage(
    '학기 등록에서 멈춘 이유',
    '가입은 했지만 학기 탭에서 이번 학기(과목·일정)를 등록하지 않은 이유를 알려 주십시오.',
    [
      '학기 등록을 해야 하는지 몰랐다 / 무엇부터 해야 할지 몰랐다',
      '강의계획서 파일이 없거나 찾기 귀찮았다',
      '강의계획서를 올렸는데 분석이 안 되거나 너무 오래 걸렸다',
      'AI가 읽은 과목·일정이 틀려서 고치기 번거로웠다',
      '직접 입력할 내용이 너무 많았다',
      '등록 중 오류가 났다',
    ]
  );

  const pageAddTask = reasonPage(
    '과제·일정 추가에서 멈춘 이유',
    '학기 등록은 했지만 과제·시험·약속 같은 일정을 추가하지 않은 이유를 알려 주십시오.',
    [
      '넣을 과제·일정이 별로 없었다',
      '어디서 추가하는지 찾지 못했다',
      '이미 다른 캘린더·메모에 적어 둬서 또 적기 귀찮았다',
      '음성 입력이 잘 알아듣지 못했다',
      '사진 입력이 잘 읽지 못했다',
      '직접 입력이 번거로웠다',
    ]
  );

  const pageStudy = reasonPage(
    '공부 시간에서 멈춘 이유',
    '일정은 추가했지만, Snoti가 잡은 공부 시간에 맞춰 공부해 본 적이 없는 이유를 알려 주십시오.',
    [
      '공부 시간이 잡혔는지 확인하지 않았다',
      '잡힌 시간대가 나와 맞지 않았다',
      '잡힌 공부 양(시간)이 맞지 않았다',
      '직접 시간을 고르는 것이 번거로웠다',
      '잡힌 공부를 어디서 시작하는지 몰랐다',
      '앱 없이 공부했고 앱에 기록하지 않았다',
      '알림이 없어서 잊어버렸다',
    ]
  );

  const pageStopped = reasonPage(
    '써 본 뒤 그만 쓰게 된 이유',
    '공부를 시작하거나 완료 표시까지 해 봤지만 지금은 거의 쓰지 않는 이유를 알려 주십시오.',
    [
      '처음엔 써 봤지만 계속 쓸 이유를 못 느꼈다',
      '일정이 틀어질 때마다 고치기 번거로웠다',
      '매번 시작·완료를 기록하기 귀찮았다',
      '알림이 없거나 적어서 잊어버렸다',
      '알림이 많거나 방해가 됐다',
      '시험·과제로 너무 바빠서',
      '오류나 느림 때문에',
    ]
  );

  // ───────── 공통 페이지: 전체 이유 · 다시 쓰게 할 것 ─────────
  const pageCommon = form
    .addPageBreakItem()
    .setTitle('전체적으로 돌아보기')
    .setHelpText('앞의 답과 겹쳐도 괜찮습니다.');

  const overallReasons = [
    '지금 쓰는 방법(캘린더·메모 등)으로 충분했다',
    '처음에 설정하고 입력할 것이 많았다',
    '무엇부터 해야 할지 몰랐다',
    '바빠서 시간이 없었다',
    '앱이 있다는 것을 잊어버렸다',
    'AI가 짠 일정이 나와 맞지 않았다',
    '오류·느림 등 앱 문제',
    '원래 공부 계획을 세우는 편이 아니다',
    '개인정보·데이터가 걱정됐다',
  ];

  form
    .addCheckboxItem()
    .setTitle('Snoti를 잘 쓰지 않게 된 이유를 모두 골라 주십시오.')
    .setChoiceValues(overallReasons)
    .showOtherOption(true)
    .setRequired(true);

  form
    .addListItem()
    .setTitle('그중 가장 큰 이유 하나는 무엇입니까?')
    .setChoiceValues(overallReasons.concat(['기타']))
    .setRequired(true);

  form
    .addScaleItem()
    .setTitle('처음 Snoti를 시작하는 것(설치부터 첫 일정 추가까지)은 얼마나 쉬웠습니까?')
    .setBounds(1, 5)
    .setLabels('매우 어려웠다', '매우 쉬웠다')
    .setRequired(true);

  form
    .addCheckboxItem()
    .setTitle('다음 중 무엇이 있었다면 Snoti를 써 봤을 것 같습니까? (최대 3개)')
    .setChoiceValues([
      '가입 없이 먼저 둘러보기',
      '강의계획서 등록 없이 바로 시작하기',
      '이미 쓰는 캘린더(구글 캘린더 등)를 가져오기',
      '처음 1분 사용 안내',
      '할 일을 알려 주는 알림',
      '일정을 더 간단하게 넣기 (한 줄 입력 등)',
      '무엇이 있어도 안 쓸 것 같다',
    ])
    .showOtherOption(true)
    .setValidation(FormApp.createCheckboxValidation().requireSelectAtMost(3).build())
    .setRequired(true);

  form
    .addScaleItem()
    .setTitle('불편한 점이 고쳐진다면 Snoti를 다시 써 볼 의향이 있습니까?')
    .setBounds(1, 5)
    .setLabels('전혀 없다', '매우 있다')
    .setRequired(true);

  form.addParagraphTextItem().setTitle('그 밖에 하고 싶은 말이 있다면 자유롭게 적어 주십시오. (선택)');

  form
    .addMultipleChoiceItem()
    .setTitle('10분 정도의 짧은 인터뷰에 참여해 주실 수 있습니까?')
    .setHelpText('"예"를 고르시면 연구진이 참가자 코드로 확인해 따로 연락드립니다.')
    .setChoiceValues(['예', '아니오'])
    .setRequired(true);

  // ───────── 꾸준히 쓰는 사람용 페이지 ─────────
  const pageActive = form
    .addPageBreakItem()
    .setTitle('꾸준히 쓰고 계신 분께')
    .setHelpText('계속 써 주셔서 감사합니다. 처음 쓸 때 어려웠던 점을 알려 주시면 다른 참가자의 진입장벽을 낮추는 데 쓰겠습니다.');

  form
    .addMultipleChoiceItem()
    .setTitle('처음 쓸 때 가장 어려웠던 단계는 어디였습니까?')
    .setChoiceValues([
      '설치(홈 화면 추가)',
      '가입·로그인',
      '학기 등록(강의계획서·직접 입력)',
      '과제·일정 추가',
      '공부 시간 잡기',
      '공부 시작·완료 기록',
      '어려운 단계는 없었다',
    ])
    .setRequired(true);

  form.addParagraphTextItem().setTitle('어떤 점이 어려웠고, 어떻게 바뀌면 좋겠습니까? (선택)');

  form
    .addMultipleChoiceItem()
    .setTitle('10분 정도의 짧은 인터뷰에 참여해 주실 수 있습니까?')
    .setHelpText('"예"를 고르시면 연구진이 참가자 코드로 확인해 따로 연락드립니다.')
    .setChoiceValues(['예', '아니오'])
    .setRequired(true);

  // ───────── 이동 규칙 ─────────
  // "어디까지 해 봤나" 답에 따라 해당 페이지로 보낸다.
  stageItem.setChoices([
    stageItem.createChoice('아직 Snoti를 열어 보지 않았다', pageNotOpened),
    stageItem.createChoice('Snoti를 열거나 홈 화면에 추가했지만, 가입은 하지 않았다', pageSignup),
    stageItem.createChoice('가입은 했지만, 학기(과목·강의계획서)를 등록하지 않았다', pageSemester),
    stageItem.createChoice('학기 등록까지 했지만, 과제·일정을 추가하지 않았다', pageAddTask),
    stageItem.createChoice('과제·일정을 추가했지만, 잡힌 공부 시간에 맞춰 공부해 본 적은 없다', pageStudy),
    stageItem.createChoice('공부를 시작하거나 완료 표시까지 해 봤지만, 지금은 거의 쓰지 않는다', pageStopped),
    stageItem.createChoice('지금도 꾸준히 쓰고 있다', pageActive),
  ]);

  // 각 '멈춘 이유' 페이지를 마치면 다음 단계 페이지가 아니라 공통 페이지로 간다.
  // (setGoToPage는 "그 페이지 바로 앞 페이지를 마쳤을 때" 갈 곳을 정한다.)
  [pageSignup, pageSemester, pageAddTask, pageStudy, pageStopped].forEach((page) => page.setGoToPage(pageCommon));
  // 공통 페이지를 마치면 꾸준히 쓰는 사람용 페이지로 넘어가지 않고 제출한다.
  pageActive.setGoToPage(FormApp.PageNavigationType.SUBMIT);

  Logger.log('응답 링크(참가자에게 보낼 주소): ' + form.getPublishedUrl());
  Logger.log('편집 링크(내가 고칠 주소): ' + form.getEditUrl());
}
