import attendeeReportReducer from "../attendee-report-reducer";
import { RECEIVE_ATTENDEE_REPORT } from "../../../actions/report-actions";

const receive = (state) =>
  attendeeReportReducer(state, {
    type: RECEIVE_ATTENDEE_REPORT,
    payload: { response: { current_page: 2, total: 31, data: [{ id: 1 }] } }
  });

describe("attendeeReportReducer", () => {
  it("keeps the page of attendees and the total", () => {
    const state = receive({
      ...attendeeReportReducer(undefined, { type: "INIT" }),
      summitId: 1
    });

    expect(state).toMatchObject({
      attendees: [{ id: 1 }],
      currentPage: 2,
      totalCount: 31
    });
  });

  it("ignores a response that lands after a summit switch", () => {
    const state = receive(attendeeReportReducer(undefined, { type: "INIT" }));

    expect(state.attendees).toEqual([]);
  });
});
