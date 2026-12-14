import smartPresentationReportReducer from "../smart-presentation-report-reducer";
import { RECEIVE_SMART_PRESENTATION_TRACK_COUNTS } from "../../../actions/report-actions";

const receiveCounts = (state) =>
  smartPresentationReportReducer(state, {
    type: RECEIVE_SMART_PRESENTATION_TRACK_COUNTS,
    payload: {
      events: [
        { id: 1, track_id: 5 },
        { id: 2, track_id: 6 },
        { id: 3, track_id: 5 }
      ]
    }
  });

describe("smartPresentationReportReducer", () => {
  it("counts the presentations in each track", () => {
    const state = receiveCounts({
      ...smartPresentationReportReducer(undefined, { type: "INIT" }),
      summitId: 1
    });

    expect(state.trackCounts).toEqual({ 5: 2, 6: 1 });
  });

  it("ignores a response that lands after a summit switch", () => {
    const state = receiveCounts(
      smartPresentationReportReducer(undefined, { type: "INIT" })
    );

    expect(state.trackCounts).toEqual({});
  });
});
