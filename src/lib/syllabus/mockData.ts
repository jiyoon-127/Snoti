import type { SyllabusCourse } from "@/lib/syllabus/schema";

// AI_MOCK_MODE가 켜져 있을 때 extractSyllabusCourse가 대신 반환하는 가짜 결과.
// 매번 조금씩 다르게 보이도록 몇 가지 변형을 두고 무작위로 하나를 고른다.
const MOCK_SYLLABUS_COURSES: SyllabusCourse[] = [
  {
    courseName: "알고리즘",
    professor: "김민준 교수",
    midtermDate: "2026-04-22",
    finalDate: "2026-06-17",
    assignments: [
      { title: "과제 1 · 정렬 알고리즘 구현", dueDate: "2026-03-20" },
      { title: "과제 2 · 그래프 탐색", dueDate: "2026-04-10" },
      { title: "팀 프로젝트 발표", dueDate: "2026-05-29" },
    ],
    gradeWeights: { midterm: 30, final: 35, assignment: 25, other: 10 },
    weightsConfident: true,
    meetings: [
      { weekday: 2, startTime: "10:00", endTime: "11:15" },
      { weekday: 4, startTime: "10:00", endTime: "11:15" },
    ],
    meetingsConfident: true,
  },
  {
    courseName: "심리학개론",
    professor: "박서연 교수",
    midtermDate: "2026-04-24",
    finalDate: "2026-06-19",
    assignments: [
      { title: "독서 리포트", dueDate: "2026-04-03" },
      { title: "조별 발표", dueDate: "2026-05-15" },
    ],
    gradeWeights: { midterm: 35, final: 35, assignment: 20, other: 10 },
    weightsConfident: true,
    meetings: [{ weekday: 1, startTime: "13:00", endTime: "15:45" }],
    meetingsConfident: true,
  },
  {
    courseName: "미시경제학",
    professor: null,
    midtermDate: "2026-04-20",
    finalDate: null,
    assignments: [
      { title: "문제풀이 과제 1", dueDate: "2026-03-27" },
      { title: "문제풀이 과제 2", dueDate: "2026-04-24" },
      { title: "기말 대체 리포트", dueDate: null },
    ],
    gradeWeights: { midterm: 30, final: 0, assignment: 20, other: 0 },
    weightsConfident: false,
    meetings: [
      { weekday: 3, startTime: "09:00", endTime: "10:15" },
      { weekday: 5, startTime: "09:00", endTime: "10:15" },
    ],
    meetingsConfident: false,
  },
];

export function pickMockSyllabusCourse(): SyllabusCourse {
  const index = Math.floor(Math.random() * MOCK_SYLLABUS_COURSES.length);
  return MOCK_SYLLABUS_COURSES[index];
}
