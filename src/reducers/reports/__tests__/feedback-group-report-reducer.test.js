import feedbackGroupReportReducer from "../feedback-group-report-reducer";
import {
  RECEIVE_FEEDBACK_GROUP_REPORT,
  REQUEST_FEEDBACK_GROUP_REPORT
} from "../../../actions/report-actions";

const requested = feedbackGroupReportReducer(undefined, {
  type: REQUEST_FEEDBACK_GROUP_REPORT,
  payload: { summitId: 1 }
});

const receive = (state, feedback) =>
  feedbackGroupReportReducer(state ?? requested, {
    type: RECEIVE_FEEDBACK_GROUP_REPORT,
    payload: { feedback }
  });

describe("feedbackGroupReportReducer", () => {
  it("names the critic and lists the speakers with the moderator last", () => {
    const state = receive(undefined, [
      {
        id: 7,
        rate: 4,
        note: "Great",
        owner: { first_name: "Bob", last_name: "Ray" },
        event: {
          id: 10,
          title: "Keynote",
          speakers: [
            { first_name: "Ann", last_name: "Lee" },
            { first_name: "Joe", last_name: "Doe" }
          ],
          moderator: { first_name: "Cy", last_name: "Fox" }
        }
      },
      {
        id: 8,
        rate: 2,
        note: null,
        owner: null,
        event: { id: 11, title: "Demo" }
      }
    ]);

    expect(state.feedback).toEqual([
      {
        id: 7,
        rate: 4,
        note: "Great",
        presentation: "Keynote",
        speakers: "Ann Lee, Joe Doe, Cy Fox",
        critic: "Bob Ray"
      },
      {
        id: 8,
        rate: 2,
        note: null,
        presentation: "Demo",
        speakers: "",
        critic: ""
      }
    ]);
  });

  it("shows only the first name when the critic's last name is missing", () => {
    const state = receive(undefined, [
      {
        id: 9,
        rate: 5,
        owner: { first_name: "Bob" },
        event: { id: 12, title: "Talk" }
      }
    ]);

    expect(state.feedback[0].critic).toBe("Bob");
  });

  it("clears the previous group's rows when a new group loads", () => {
    const loaded = receive(undefined, [
      { id: 7, rate: 4, owner: null, event: { id: 10, title: "Keynote" } }
    ]);

    const state = feedbackGroupReportReducer(loaded, {
      type: REQUEST_FEEDBACK_GROUP_REPORT,
      payload: {}
    });

    expect(state.feedback).toEqual([]);
  });

  it("ignores a late response that arrives after a summit switch or logout", () => {
    const state = feedbackGroupReportReducer(
      { feedback: [], summitId: null },
      {
        type: RECEIVE_FEEDBACK_GROUP_REPORT,
        payload: { feedback: [{ id: 7, rate: 4, event: { id: 10 } }] }
      }
    );

    expect(state.feedback).toEqual([]);
  });
});
