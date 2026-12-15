import feedbackReportReducer from "../feedback-report-reducer";
import {
  RECEIVE_FEEDBACK_REPORT,
  REQUEST_FEEDBACK_REPORT
} from "../../../actions/report-actions";

const event = {
  id: 10,
  title: "Keynote",
  class_name: "Presentation",
  track_id: 5,
  speakers: [
    { id: 1, first_name: "Ann", last_name: "Lee" },
    { id: 2, first_name: "Bo", last_name: "Kim" }
  ],
  moderator: { id: 3, first_name: "Cy", last_name: "Ray" },
  feedback: [
    { id: 100, rate: 5, note: "great", owner: { first_name: "Dee" } },
    { id: 101, rate: 4, note: "" }
  ]
};

const receive = (state) =>
  feedbackReportReducer(state, {
    type: RECEIVE_FEEDBACK_REPORT,
    payload: { events: [event] }
  });

describe("feedbackReportReducer", () => {
  it("lists the moderator after the speakers and names critics without a hidden last name", () => {
    const requested = feedbackReportReducer(undefined, {
      type: REQUEST_FEEDBACK_REPORT,
      payload: { summitId: 1 }
    });

    expect(receive(requested).events).toEqual([
      {
        id: 10,
        title: "Keynote",
        isPresentation: true,
        trackId: 5,
        speakers: [
          { id: 1, name: "Ann Lee" },
          { id: 2, name: "Bo Kim" }
        ],
        speakerNames: "Ann Lee, Bo Kim, Cy Ray",
        feedback: [
          { id: 100, rate: 5, note: "great", critic: "Dee" },
          { id: 101, rate: 4, note: "", critic: "" }
        ]
      }
    ]);
  });

  it("ignores a response that arrives after a summit switch or logout", () => {
    expect(receive(undefined).events).toEqual([]);
  });
});
