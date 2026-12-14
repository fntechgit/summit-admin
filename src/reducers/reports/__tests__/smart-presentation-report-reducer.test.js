import smartPresentationReportReducer from "../smart-presentation-report-reducer";
import { RECEIVE_SMART_PRESENTATION_TRACK_COUNTS } from "../../../actions/report-actions";

describe("smartPresentationReportReducer", () => {
  it("counts the presentations in each track", () => {
    const state = smartPresentationReportReducer(undefined, {
      type: RECEIVE_SMART_PRESENTATION_TRACK_COUNTS,
      payload: {
        events: [
          { id: 1, track_id: 5 },
          { id: 2, track_id: 6 },
          { id: 3, track_id: 5 }
        ]
      }
    });

    expect(state.trackCounts).toEqual({ 5: 2, 6: 1 });
  });
});
