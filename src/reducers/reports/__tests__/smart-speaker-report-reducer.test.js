import smartSpeakerReportReducer from "../smart-speaker-report-reducer";
import { RECEIVE_SMART_SPEAKER_REPORT } from "../../../actions/report-actions";
import { SET_CURRENT_SUMMIT } from "../../../actions/summit-actions";

describe("smartSpeakerReportReducer", () => {
  it("ignores a response that lands after a summit switch", () => {
    const loaded = {
      ...smartSpeakerReportReducer(undefined, { type: "INIT" }),
      summitId: 1,
      speakers: [{ id: 1 }],
      totalCount: 1
    };
    const switched = smartSpeakerReportReducer(loaded, {
      type: SET_CURRENT_SUMMIT,
      payload: {}
    });

    const state = smartSpeakerReportReducer(switched, {
      type: RECEIVE_SMART_SPEAKER_REPORT,
      payload: { response: { current_page: 1, total: 1, data: [{ id: 2 }] } }
    });

    expect(state.speakers).toEqual([]);
    expect(state.totalCount).toBe(0);
  });
});
