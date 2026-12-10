import roomManifestReportReducer from "../room-manifest-report-reducer";
import {
  RECEIVE_ROOM_MANIFEST_REPORT,
  REQUEST_ROOM_MANIFEST_REPORT
} from "../../../actions/report-actions";

const requested = roomManifestReportReducer(undefined, {
  type: REQUEST_ROOM_MANIFEST_REPORT,
  payload: {
    term: "",
    trackIds: [],
    roomIds: [],
    order: "start_date",
    orderDir: 1,
    summitTZ: "America/Chicago"
  }
});

const receive = (data) =>
  roomManifestReportReducer(requested, {
    type: RECEIVE_ROOM_MANIFEST_REPORT,
    payload: { response: { total: data.length, data } }
  });

describe("roomManifestReportReducer", () => {
  it("formats the day and time in the summit time zone and counts the largest session's speakers", () => {
    const state = receive([
      {
        id: 1,
        start_date: 1791903600,
        end_date: 1791907200,
        speakers: [{ id: 1 }, { id: 2 }, { id: 3 }]
      },
      { id: 2, start_date: 1791988200, end_date: 1791991800 }
    ]);

    expect(state.events.map(({ day, time }) => ({ day, time }))).toEqual([
      { day: "Tuesday 13th", time: "10:00 am - 11:00 am" },
      { day: "Wednesday 14th", time: "9:30 am - 10:30 am" }
    ]);
    expect(state.speakerTotal).toBe(3);
    expect(state.totalCount).toBe(2);
  });

  it("keeps one speaker column when no session has speakers", () => {
    const state = receive([
      { id: 1, start_date: 1791903600, end_date: 1791907200, speakers: [] }
    ]);

    expect(state.speakerTotal).toBe(1);
  });

  it("ignores a response that arrives after a summit switch or logout", () => {
    const state = roomManifestReportReducer(undefined, {
      type: RECEIVE_ROOM_MANIFEST_REPORT,
      payload: {
        response: {
          total: 1,
          data: [{ id: 1, start_date: 1791903600, end_date: 1791907200 }]
        }
      }
    });

    expect(state.events).toEqual([]);
  });
});
