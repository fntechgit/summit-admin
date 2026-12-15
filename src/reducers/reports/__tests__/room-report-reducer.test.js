import roomReportReducer from "../room-report-reducer";
import {
  RECEIVE_ROOM_REPORT,
  REQUEST_ROOM_REPORT
} from "../../../actions/report-actions";

const event = { id: 1, start_date: 1791903600, end_date: 1791907200 };

describe("roomReportReducer", () => {
  it("clears the previous rows on a new load and formats the day and time in the summit time zone", () => {
    const loaded = { events: [{ id: 9 }], summitTZ: "UTC" };
    const requested = roomReportReducer(loaded, {
      type: REQUEST_ROOM_REPORT,
      payload: { term: "ann", summitTZ: "America/Chicago" }
    });
    expect(requested.events).toEqual([]);

    const state = roomReportReducer(requested, {
      type: RECEIVE_ROOM_REPORT,
      payload: { events: [event] }
    });

    expect(state.events).toEqual([
      { ...event, day: "Tuesday 13th", time: "10:00 am - 11:00 am" }
    ]);
  });

  it("ignores a response that arrives after a summit switch or logout", () => {
    const state = roomReportReducer(undefined, {
      type: RECEIVE_ROOM_REPORT,
      payload: { events: [event] }
    });

    expect(state.events).toEqual([]);
  });
});
