import configureStore from "redux-mock-store";
import thunk from "redux-thunk";
import flushPromises from "flush-promises";
import {
  downloadFileByContent,
  getRequest,
  START_LOADING,
  STOP_LOADING
} from "openstack-uicore-foundation/lib/utils/actions";
import * as methods from "../../utils/methods";
import {
  exportFeedbackReport,
  exportRoomManifestReport,
  getFeedbackReport,
  getFeedbackReportRows,
  getRoomManifestReport,
  RECEIVE_FEEDBACK_REPORT,
  RECEIVE_ROOM_MANIFEST_REPORT,
  REQUEST_FEEDBACK_REPORT,
  REQUEST_ROOM_MANIFEST_REPORT
} from "../report-actions";

jest.mock("openstack-uicore-foundation/lib/utils/actions", () => ({
  __esModule: true,
  ...jest.requireActual("openstack-uicore-foundation/lib/utils/actions"),
  getRequest: jest.fn(),
  downloadFileByContent: jest.fn()
}));

jest.mock("i18n-react/dist/i18n-react", () => ({
  __esModule: true,
  default: { translate: (key) => key }
}));

const mockStore = configureStore([thunk]);

describe("report actions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.API_BASE_URL = "https://api.test";
    jest.spyOn(methods, "getAccessTokenSafely").mockResolvedValue("TOKEN");
  });

  it("loads every page of the filtered room manifest, starts loading before the token resolves and drops a superseded call's late response", async () => {
    const sentParams = [];
    let releaseStale;
    getRequest.mockImplementation(() => (params) => () => {
      sentParams.push(params);
      if (sentParams.length === 1) {
        return new Promise((resolve) => {
          releaseStale = () =>
            resolve({ response: { last_page: 1, data: [{ id: "stale" }] } });
        });
      }
      return Promise.resolve({
        response: { last_page: 2, data: [{ id: `fresh-${params.page}` }] }
      });
    });

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1, time_zone_id: "UTC" } }
    });
    const stalePromise = store.dispatch(getRoomManifestReport());
    expect(store.getActions().map((a) => a.type)).toEqual([
      START_LOADING,
      REQUEST_ROOM_MANIFEST_REPORT
    ]);
    await flushPromises();

    await store.dispatch(
      getRoomManifestReport("ann", [3, 4], [7], "location", -1)
    );
    releaseStale();
    await stalePromise;
    await flushPromises();

    expect(sentParams[1]["filter[]"]).toEqual([
      "published==1",
      "class_name==Presentation",
      "track_id==3||4",
      "location_id==7",
      "title=@ann,abstract=@ann,speaker=@ann,speaker_email=@ann"
    ]);
    expect(sentParams.map((p) => [p.page, p.order])).toEqual([
      [1, "+start_date"],
      [1, "-location,+start_date"],
      [2, "-location,+start_date"]
    ]);
    const actions = store.getActions();
    const receives = actions.filter(
      (a) => a.type === RECEIVE_ROOM_MANIFEST_REPORT
    );
    expect(receives).toHaveLength(1);
    expect(receives[0].payload.response.data).toEqual([
      { id: "fresh-1" },
      { id: "fresh-2" }
    ]);
    expect(actions[actions.length - 1].type).toBe(STOP_LOADING);
  });

  it("clears the rows when the room manifest fails to load", async () => {
    getRequest.mockImplementation(
      () => () => () => Promise.reject(new Error("500"))
    );
    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1, time_zone_id: "UTC" } }
    });

    await store.dispatch(getRoomManifestReport("ann"));

    const actions = store.getActions();
    expect(actions.slice(-2)).toEqual([
      {
        type: RECEIVE_ROOM_MANIFEST_REPORT,
        payload: { response: { total: 0, data: [] } }
      },
      expect.objectContaining({ type: STOP_LOADING })
    ]);
  });

  it("exports the loaded room manifest with a column per speaker of the largest session", () => {
    const toCSVSpy = jest.spyOn(methods, "toCSV");
    const event = {
      day: "Tuesday 13th",
      start_date: 1791903600,
      time: "10:00 am - 11:00 am",
      location: { name: "Room A", capacity: 50, venue: { name: "Hall" } },
      type: { name: "Panel" }
    };
    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } },
      roomManifestReportState: {
        speakerTotal: 2,
        events: [
          {
            ...event,
            id: 1,
            title: "Keynote",
            speakers: [
              {
                first_name: "Ann",
                last_name: "Lee",
                title: "CTO",
                company: "Acme",
                email: "ann@acme.com",
                phone_number: "555",
                affiliations: [
                  { is_current: true, organization: { name: "Acme" } },
                  { is_current: true, organization: { name: "OCP" } },
                  { is_current: false, organization: { name: "Old Co" } }
                ]
              },
              {
                first_name: "Bo",
                last_name: "Kim",
                affiliations: [
                  { is_current: true, organization: { name: "Beta" } }
                ]
              }
            ],
            moderator: {
              first_name: "Cy",
              last_name: "Ray",
              email: "cy@x.com"
            },
            media_uploads: [
              { id: 8, filename: "a.pdf", public_url: "https://cdn/a.pdf" },
              { id: 9, filename: "b.pdf", private_url: "https://s3/b.pdf" }
            ]
          },
          { ...event, id: 2, title: "Panel", speakers: [], moderator: null }
        ]
      }
    });

    store.dispatch(exportRoomManifestReport());

    expect(toCSVSpy).toHaveBeenCalledWith([
      [
        "reports.columns.date",
        "reports.columns.event_id",
        "reports.columns.time",
        "reports.columns.activity",
        "reports.columns.room",
        "reports.columns.venue",
        "reports.columns.capacity",
        "reports.columns.speaker_count",
        "reports.columns.session_type",
        "reports.columns.materials",
        "reports.columns.moderator",
        "reports.columns.speaker",
        "reports.columns.speaker"
      ],
      [
        "Tuesday 13th",
        1,
        "10:00 am - 11:00 am",
        "Keynote",
        "Room A",
        "Hall",
        50,
        2,
        "Panel",
        "https://cdn/a.pdf, https://s3/b.pdf",
        "Cy Ray\ncy@x.com",
        "Ann Lee\nCTO, Acme / OCP\nann@acme.com\n555",
        "Bo Kim\nBeta"
      ],
      [
        "Tuesday 13th",
        2,
        "10:00 am - 11:00 am",
        "Panel",
        "Room A",
        "Hall",
        50,
        0,
        "Panel",
        "",
        "",
        "",
        ""
      ]
    ]);
    expect(downloadFileByContent).toHaveBeenCalledWith(
      "1-room-manifest-report.csv",
      expect.stringMatching(/^\uFEFF/),
      "text/csv;charset=utf-8"
    );
  });

  it("loads every page of the summit's events with their feedback and drops a superseded call's late response", async () => {
    const sentParams = [];
    let releaseStale;
    getRequest.mockImplementation(() => (params) => () => {
      sentParams.push(params);
      if (sentParams.length === 1) {
        return new Promise((resolve) => {
          releaseStale = () =>
            resolve({ response: { last_page: 1, data: [{ id: "stale" }] } });
        });
      }
      return Promise.resolve({
        response: { last_page: 2, data: [{ id: `fresh-${params.page}` }] }
      });
    });

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } }
    });
    const stalePromise = store.dispatch(getFeedbackReport());
    expect(store.getActions().map((a) => a.type)).toEqual([
      START_LOADING,
      REQUEST_FEEDBACK_REPORT
    ]);
    await flushPromises();

    await store.dispatch(getFeedbackReport());
    releaseStale();
    await stalePromise;
    await flushPromises();

    expect(sentParams[1]).toMatchObject({
      expand: "feedback,feedback.owner,speakers,moderator",
      relations: "none,speakers.none,moderator.none",
      fields:
        "id,title,class_name,track_id,speakers.id,speakers.first_name,speakers.last_name,moderator.id,moderator.first_name,moderator.last_name,feedback.id,feedback.rate,feedback.note"
    });
    const receives = store
      .getActions()
      .filter((a) => a.type === RECEIVE_FEEDBACK_REPORT);
    expect(receives).toHaveLength(1);
    expect(receives[0].payload.events).toEqual([
      { id: "fresh-1" },
      { id: "fresh-2" }
    ]);
  });

  describe("feedback report rows", () => {
    const tracks = [
      { id: 5, name: "Cloud" },
      { id: 6, name: "Edge" }
    ];
    const ann = { id: 1, name: "Ann Lee" };
    const bo = { id: 2, name: "Bo Kim" };
    const events = [
      {
        id: 10,
        title: "Keynote",
        isPresentation: true,
        trackId: 5,
        speakers: [ann, bo],
        speakerNames: "Ann Lee, Bo Kim, Cy Ray",
        feedback: [
          { id: 100, rate: 5, note: "great", critic: "Dee" },
          { id: 101, rate: 4, note: "", critic: "Eve" },
          { id: 102, rate: 4, note: "", critic: "Fay" }
        ]
      },
      {
        id: 11,
        title: "Lunch",
        isPresentation: false,
        trackId: 5,
        speakers: [],
        speakerNames: "",
        feedback: [{ id: 103, rate: 1, note: "cold", critic: "Gus" }]
      },
      {
        id: 12,
        title: "Panel",
        isPresentation: true,
        trackId: 6,
        speakers: [ann],
        speakerNames: "Ann Lee",
        feedback: [{ id: 104, rate: 2, note: "", critic: "Hal" }]
      },
      {
        id: 13,
        title: "No votes",
        isPresentation: true,
        trackId: 6,
        speakers: [bo],
        speakerNames: "Bo Kim",
        feedback: []
      }
    ];
    const rowsOf = (group, term = "") =>
      getFeedbackReportRows(events, group, tracks, term, -1);

    it("lists each feedback with its presentation, best rated first", () => {
      expect(
        rowsOf("feedback").map((r) => [r.id, r.presentation, r.critic])
      ).toEqual([
        [100, "Keynote", "Dee"],
        [101, "Keynote", "Eve"],
        [102, "Keynote", "Fay"],
        [104, "Panel", "Hal"],
        [103, "Lunch", "Gus"]
      ]);
    });

    it("averages presentations with feedback, rounded to 2 decimals", () => {
      expect(rowsOf("presentation")).toEqual([
        {
          id: 10,
          name: "Keynote",
          speakers: "Ann Lee, Bo Kim, Cy Ray",
          count: 3,
          rate: 4.33
        },
        { id: 12, name: "Panel", speakers: "Ann Lee", count: 1, rate: 2 }
      ]);
    });

    it("averages every event of a track", () => {
      expect(rowsOf("track")).toEqual([
        { id: 5, name: "Cloud", count: 4, rate: 3.5 },
        { id: 6, name: "Edge", count: 1, rate: 2 }
      ]);
    });

    it("averages a speaker's feedback across their presentations, leaving out moderators", () => {
      expect(rowsOf("speaker")).toEqual([
        { id: 2, name: "Bo Kim", count: 3, rate: 4.33 },
        { id: 1, name: "Ann Lee", count: 4, rate: 3.75 }
      ]);
    });

    it("searches the name, presentation, speakers and critic, ignoring case", () => {
      expect(rowsOf("feedback", "gus").map((r) => r.id)).toEqual([103]);
      expect(rowsOf("feedback", "bo kim").map((r) => r.id)).toEqual([
        100, 101, 102
      ]);
      expect(rowsOf("track", "edge").map((r) => r.id)).toEqual([6]);
    });

    it("exports the grouped rows with the view's columns", () => {
      const toCSVSpy = jest.spyOn(methods, "toCSV");
      const store = mockStore({
        currentSummitState: { currentSummit: { id: 1, tracks } },
        feedbackReportState: { events }
      });

      store.dispatch(exportFeedbackReport("track", "", 1));

      expect(toCSVSpy).toHaveBeenCalledWith([
        [
          "reports.columns.rate",
          "reports.columns.track",
          "reports.columns.count"
        ],
        [2, "Edge", 1],
        [3.5, "Cloud", 4]
      ]);
      expect(downloadFileByContent).toHaveBeenCalledWith(
        "1-feedback-report-by-track.csv",
        expect.any(String),
        "text/csv;charset=utf-8"
      );
    });
  });
});
