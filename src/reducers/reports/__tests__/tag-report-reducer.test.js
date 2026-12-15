import tagReportReducer from "../tag-report-reducer";
import { RECEIVE_TAG_REPORT } from "../../../actions/report-actions";

describe("tagReportReducer", () => {
  it("counts the published events that use each tag", () => {
    const state = tagReportReducer(
      { tags: [], summitId: 1 },
      {
        type: RECEIVE_TAG_REPORT,
        payload: {
          events: [
            {
              id: 1,
              tags: [
                { id: 5, tag: "ai" },
                { id: 6, tag: "cloud" }
              ]
            },
            { id: 2, tags: [{ id: 5, tag: "ai" }] },
            { id: 3 }
          ]
        }
      }
    );

    expect(state.tags).toEqual([
      { id: 5, tag: "ai", count: 2 },
      { id: 6, tag: "cloud", count: 1 }
    ]);
  });

  it("ignores a response that lands after a summit switch or logout", () => {
    const state = tagReportReducer(undefined, {
      type: RECEIVE_TAG_REPORT,
      payload: { events: [{ id: 1, tags: [{ id: 5, tag: "ai" }] }] }
    });

    expect(state.tags).toEqual([]);
  });
});
