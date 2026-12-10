import configureStore from "redux-mock-store";
import thunk from "redux-thunk";
import flushPromises from "flush-promises";
import {
  downloadFileByContent,
  getRawCSV,
  getRequest,
  SET_SNACKBAR_MESSAGE,
  START_LOADING,
  STOP_LOADING
} from "openstack-uicore-foundation/lib/utils/actions";
import * as methods from "../../utils/methods";
import {
  exportRsvpReport,
  getRsvpReport,
  RECEIVE_RSVP_REPORT
} from "../report-actions";

jest.mock("openstack-uicore-foundation/lib/utils/actions", () => ({
  __esModule: true,
  ...jest.requireActual("openstack-uicore-foundation/lib/utils/actions"),
  getRequest: jest.fn(),
  getRawCSV: jest.fn(),
  downloadFileByContent: jest.fn()
}));

const mockStore = configureStore([thunk]);

describe("RSVP report actions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.API_BASE_URL = "https://api.test";
    jest.spyOn(methods, "getAccessTokenSafely").mockResolvedValue("TOKEN");
  });

  it("filters RSVP events, starts loading before the token resolves and drops a superseded call's late response", async () => {
    const sentParams = [];
    let releaseStale;
    getRequest.mockImplementation(
      (requestAC, receiveAC) => (params) => (dispatch) => {
        sentParams.push(params);
        if (sentParams.length === 1) {
          return new Promise((resolve) => {
            releaseStale = () => {
              dispatch(receiveAC({ response: { data: [{ id: "stale" }] } }));
              resolve();
            };
          });
        }
        dispatch(receiveAC({ response: { data: [{ id: "fresh" }] } }));
        return Promise.resolve();
      }
    );

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } }
    });
    const stalePromise = store.dispatch(getRsvpReport());
    expect(store.getActions()[0].type).toBe(START_LOADING);
    await flushPromises();

    await store.dispatch(getRsvpReport("42", 1, 50, "title", -1));
    releaseStale();
    await stalePromise;
    await flushPromises();

    expect(sentParams.map((p) => p["filter[]"])).toEqual([
      ["rsvp_type<>None", "class_name==Presentation"],
      [
        "rsvp_type<>None",
        "class_name==Presentation",
        "title=@42,abstract=@42,speaker=@42,speaker_email=@42,id==42"
      ]
    ]);
    expect(sentParams.map((p) => p.order)).toEqual(["+start_date", "-title"]);
    const actions = store.getActions();
    const receives = actions.filter((a) => a.type === RECEIVE_RSVP_REPORT);
    expect(receives).toHaveLength(1);
    expect(receives[0].payload.response.data).toEqual([{ id: "fresh" }]);
    expect(actions[actions.length - 1].type).toBe(STOP_LOADING);
  });

  it("exports every page of the events CSV with the same filter and order", async () => {
    getRawCSV
      .mockResolvedValueOnce("id,title\n1,a")
      .mockResolvedValueOnce("id,title\n2,b");
    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } },
      rsvpReportState: { totalCount: 201 }
    });

    await store.dispatch(exportRsvpReport("keynote", "title", 1));

    expect(getRawCSV.mock.calls.map(([, p]) => p.page)).toEqual([1, 2]);
    const [url, params] = getRawCSV.mock.calls[0];
    expect(url).toBe("https://api.test/api/v1/summits/1/events/csv");
    expect(params["filter[]"]).toEqual([
      "rsvp_type<>None",
      "class_name==Presentation",
      "title=@keynote,abstract=@keynote,speaker=@keynote,speaker_email=@keynote"
    ]);
    expect(params.order).toBe("+title");
    expect(params.per_page).toBe(200);
    expect(downloadFileByContent).toHaveBeenCalledWith(
      "1-rsvp-report.csv",
      "id,title\n1,a\n2,b",
      "text/csv;charset=utf-8"
    );
  });

  it("shows an error and downloads nothing when a CSV page fails", async () => {
    getRawCSV
      .mockResolvedValueOnce("id,title\n1,a")
      .mockResolvedValueOnce(undefined);
    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } },
      rsvpReportState: { totalCount: 201 }
    });

    await store.dispatch(exportRsvpReport("", "title", 1));

    expect(downloadFileByContent).not.toHaveBeenCalled();
    expect(store.getActions()).toContainEqual(
      expect.objectContaining({
        type: SET_SNACKBAR_MESSAGE,
        payload: expect.objectContaining({ type: "error" })
      })
    );
  });
});
