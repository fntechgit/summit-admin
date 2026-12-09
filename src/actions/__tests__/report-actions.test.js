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
  exportRsvpEventReport,
  exportRsvpReport,
  getRsvpEventReport,
  getRsvpEventTemplate,
  getRsvpReport,
  RECEIVE_RSVP_EVENT_REPORT,
  RECEIVE_RSVP_EVENT_TEMPLATE,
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
  
  it("searches an event's RSVPs by owner, starts loading before the token resolves and drops a superseded call's late response", async () => {
    const sent = [];
    let releaseStale;
    getRequest.mockImplementation(
      (requestAC, receiveAC, url) => (params) => (dispatch) => {
        sent.push({ url, params });
        if (sent.length === 1) {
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
    const stalePromise = store.dispatch(getRsvpEventReport(7));
    expect(store.getActions()[0].type).toBe(START_LOADING);
    await flushPromises();

    await store.dispatch(getRsvpEventReport(7, "ann", 1, 50));
    releaseStale();
    await stalePromise;
    await flushPromises();

    expect(sent[1].url).toBe(
      "https://api.test/api/v1/summits/1/events/7/rsvps"
    );
    expect(sent.map(({ params }) => params["filter[]"])).toEqual([
      undefined,
      ["owner_full_name=@ann,owner_email=@ann"]
    ]);
    expect(sent[1].params).toMatchObject({
      expand: "answers",
      order: "+id",
      page: 1,
      per_page: 50
    });
    const actions = store.getActions();
    const receives = actions.filter(
      (a) => a.type === RECEIVE_RSVP_EVENT_REPORT
    );
    expect(receives).toHaveLength(1);
    expect(receives[0].payload.response.data).toEqual([{ id: "fresh" }]);
    expect(actions[actions.length - 1].type).toBe(STOP_LOADING);
  });

  it("drops the previous event's late RSVP template", async () => {
    const urls = [];
    let releaseStale;
    getRequest.mockImplementation(
      (requestAC, receiveAC, url) => () => (dispatch) => {
        urls.push(url);
        if (urls.length === 1) {
          return new Promise((resolve) => {
            releaseStale = () => {
              dispatch(receiveAC({ response: { id: 7 } }));
              resolve();
            };
          });
        }
        dispatch(receiveAC({ response: { id: 8 } }));
        return Promise.resolve();
      }
    );

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } }
    });
    const stalePromise = store.dispatch(getRsvpEventTemplate(7));
    await flushPromises();

    await store.dispatch(getRsvpEventTemplate(8));
    releaseStale();
    await stalePromise;
    await flushPromises();

    expect(urls[1]).toBe("https://api.test/api/v1/summits/1/events/8");
    const actions = store.getActions();
    const receives = actions.filter(
      (a) => a.type === RECEIVE_RSVP_EVENT_TEMPLATE
    );
    expect(receives).toHaveLength(1);
    expect(receives[0].payload.response).toEqual({ id: 8 });
    expect(actions[actions.length - 1].type).toBe(STOP_LOADING);
  });

  it("drops the previous event's late RSVPs once a new event's template is requested", async () => {
    let releaseStale;
    getRequest.mockImplementation(
      (requestAC, receiveAC, url) => () => (dispatch) => {
        if (url.endsWith("/events/7/rsvps")) {
          return new Promise((resolve) => {
            releaseStale = () => {
              dispatch(receiveAC({ response: { data: [{ id: "stale" }] } }));
              resolve();
            };
          });
        }
        dispatch(receiveAC({ response: { id: 8 } }));
        return Promise.resolve();
      }
    );

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } }
    });
    const stalePromise = store.dispatch(getRsvpEventReport(7));
    await flushPromises();

    await store.dispatch(getRsvpEventTemplate(8));
    releaseStale();
    await stalePromise;
    await flushPromises();

    const types = store.getActions().map((a) => a.type);
    expect(types).toContain(RECEIVE_RSVP_EVENT_TEMPLATE);
    expect(types).not.toContain(RECEIVE_RSVP_EVENT_REPORT);
  });

  it("exports every page of an event's RSVPs with one column per question and multi-choice ids as values", async () => {
    const pageOf = (data) => () => () =>
      Promise.resolve({ response: { data } });
    getRequest
      .mockImplementationOnce(() =>
        pageOf([
          {
            id: 1,
            answers: [
              { question_id: "10", value: "Ann" },
              { question_id: "11", value: "100,102" }
            ]
          }
        ])
      )
      .mockImplementationOnce(() =>
        pageOf([{ id: 2, answers: [{ question_id: "11", value: "999" }] }])
      );
    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } },
      rsvpEventReportState: {
        totalCount: 201,
        questions: [
          { id: 10, label: "Name" },
          {
            id: 11,
            label: "Diet",
            values: [
              { id: 100, value: "Vegan" },
              { id: 102, value: "Halal" }
            ]
          }
        ]
      }
    });

    const toCSVSpy = jest.spyOn(methods, "toCSV");

    await store.dispatch(exportRsvpEventReport(7, "ann"));

    expect(getRequest.mock.calls[0][2]).toBe(
      "https://api.test/api/v1/summits/1/events/7/rsvps"
    );
    expect(toCSVSpy).toHaveBeenCalledWith([
      ["#", "Name", "Diet"],
      [1, "Ann", "Vegan, Halal"],
      [2, "", ""]
    ]);
    expect(downloadFileByContent).toHaveBeenCalledWith(
      "1-rsvp-report-7.csv",
      expect.stringMatching(/^\uFEFF/),
      "text/csv;charset=utf-8"
    );
  });
});
