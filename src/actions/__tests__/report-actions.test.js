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
  exportFeedbackGroupReport,
  exportPresentationVideoReport,
  exportRoomManifestReport,
  getFeedbackGroupReport,
  getPresentationVideoReport,
  getRoomManifestReport,
  RECEIVE_FEEDBACK_GROUP_REPORT,
  RECEIVE_PRESENTATION_VIDEO_REPORT,
  RECEIVE_ROOM_MANIFEST_REPORT,
  REQUEST_FEEDBACK_GROUP_REPORT,
  REQUEST_PRESENTATION_VIDEO_REPORT,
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

// call 1 waits until released, so call 2 finishes first
const mockSupersededFirstCall = (freshResponse) => {
  const sentParams = [];
  let release;
  getRequest.mockImplementation(() => (params) => () => {
    sentParams.push(params);
    if (sentParams.length === 1) {
      return new Promise((resolve) => {
        release = () =>
          resolve({ response: { last_page: 1, data: [{ id: "stale" }] } });
      });
    }
    return Promise.resolve({ response: freshResponse(params) });
  });
  return { sentParams, releaseStale: () => release() };
};

describe("report actions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.API_BASE_URL = "https://api.test";
    jest.spyOn(methods, "getAccessTokenSafely").mockResolvedValue("TOKEN");
  });

  it("loads every page of the filtered room manifest, starts loading before the token resolves and drops a superseded call's late response", async () => {
    const { sentParams, releaseStale } = mockSupersededFirstCall((params) => ({
      last_page: 2,
      data: [{ id: `fresh-${params.page}` }]
    }));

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
                phone_number: "555"
              },
              { first_name: "Bo", last_name: "Kim" }
            ],
            moderator: {
              first_name: "Cy",
              last_name: "Ray",
              email: "cy@x.com"
            },
            media_uploads: [
              { id: 8, filename: "a.pdf", public_url: "https://cdn/a.pdf" },
              { id: 9, filename: "b.pdf", public_url: "https://cdn/b.pdf" }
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
        "https://cdn/a.pdf, https://cdn/b.pdf",
        "Cy Ray\ncy@x.com",
        "Ann Lee\nCTO, Acme\nann@acme.com\n555",
        "Bo Kim"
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

  it("loads presentations with their videos and tags, starts loading before the token resolves and drops a superseded call's late response", async () => {
    const { sentParams, releaseStale } = mockSupersededFirstCall(() => ({
      last_page: 1,
      data: [{ id: "fresh" }]
    }));

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1, time_zone_id: "UTC" } }
    });
    const stalePromise = store.dispatch(getPresentationVideoReport());
    expect(store.getActions().map((a) => a.type)).toEqual([
      START_LOADING,
      REQUEST_PRESENTATION_VIDEO_REPORT
    ]);
    await flushPromises();

    await store.dispatch(
      getPresentationVideoReport("ann", [3], [7, 8], "id", -1)
    );
    releaseStale();
    await stalePromise;
    await flushPromises();

    expect(sentParams[1]).toMatchObject({
      "filter[]": [
        "class_name==Presentation",
        "track_id==3",
        "location_id==7||8",
        "title=@ann,abstract=@ann,speaker=@ann,speaker_email=@ann"
      ],
      expand: "location,location.venue,tags,videos",
      order: "-id"
    });
    expect(sentParams[0].order).toBe("+start_date");
    const receives = store
      .getActions()
      .filter((a) => a.type === RECEIVE_PRESENTATION_VIDEO_REPORT);
    expect(receives).toHaveLength(1);
    expect(receives[0].payload.response.data).toEqual([{ id: "fresh" }]);
  });

  it("exports the loaded presentations with their first video", () => {
    const toCSVSpy = jest.spyOn(methods, "toCSV");
    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } },
      presentationVideoReportState: {
        events: [
          {
            id: 5,
            title: "Keynote",
            time: "Tue, Oct 13 2026 10:00 am - 11:00 am",
            tagNames: "ai, cloud",
            location: { name: "Room A", venue: { name: "Hall" } },
            youtubeId: "abc",
            externalUrl: "https://v/abc"
          }
        ]
      }
    });

    store.dispatch(exportPresentationVideoReport());

    expect(toCSVSpy).toHaveBeenCalledWith([
      [
        "reports.columns.event_id",
        "reports.columns.date_time",
        "reports.columns.tags",
        "reports.columns.event",
        "reports.columns.room",
        "reports.columns.venue",
        "reports.columns.youtube_id",
        "reports.columns.external_url"
      ],
      [
        5,
        "Tue, Oct 13 2026 10:00 am - 11:00 am",
        "ai, cloud",
        "Keynote",
        "Room A",
        "Hall",
        "abc",
        "https://v/abc"
      ]
    ]);
    expect(downloadFileByContent).toHaveBeenCalledWith(
      "1-video-output-report.csv",
      expect.stringMatching(/^\uFEFF/),
      "text/csv;charset=utf-8"
    );
  });

  it("loads the group's published events, then each event's feedback, starts loading before the token resolves and drops a superseded call's late response", async () => {
    const { sentParams, releaseStale } = mockSupersededFirstCall((params) =>
      params.expand === "owner"
        ? { last_page: 1, data: [{ id: 7, rate: 4 }] }
        : { last_page: 1, data: [{ id: 10, title: "Keynote" }] }
    );

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } }
    });
    const stalePromise = store.dispatch(getFeedbackGroupReport("speaker", "1"));
    expect(store.getActions().map((a) => a.type)).toEqual([
      START_LOADING,
      REQUEST_FEEDBACK_GROUP_REPORT
    ]);
    await flushPromises();

    await store.dispatch(getFeedbackGroupReport("track", "3"));
    releaseStale();
    await stalePromise;
    await flushPromises();

    expect(sentParams[0]["filter[]"]).toEqual([
      "published==1",
      "speaker_id==1"
    ]);
    expect(sentParams[1]["filter[]"]).toEqual(["published==1", "track_id==3"]);
    expect(getRequest.mock.calls[2][2]).toBe(
      "https://api.test/api/v1/summits/1/events/10/feedback"
    );
    expect(sentParams[2].expand).toBe("owner");
    // the stale call's events never load their feedback
    expect(sentParams).toHaveLength(3);
    const actions = store.getActions();
    const receives = actions.filter(
      (a) => a.type === RECEIVE_FEEDBACK_GROUP_REPORT
    );
    expect(receives).toHaveLength(1);
    expect(receives[0].payload.feedback).toEqual([
      { id: 7, rate: 4, event: { id: 10, title: "Keynote" } }
    ]);
    expect(actions[actions.length - 1].type).toBe(STOP_LOADING);
  });

  it("exports the searched feedback in the page's rate order", () => {
    const toCSVSpy = jest.spyOn(methods, "toCSV");
    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } },
      feedbackGroupReportState: {
        feedback: [
          {
            rate: 2,
            presentation: "Keynote",
            speakers: "Ann Lee",
            critic: "Bob Ray",
            note: "ok"
          },
          {
            rate: 5,
            presentation: "Panel",
            speakers: "Joe Doe",
            critic: "Ann Hill",
            note: "great"
          },
          {
            rate: 1,
            presentation: "Demo",
            speakers: "Joe Doe",
            critic: "Cy Fox",
            note: "meh"
          }
        ]
      }
    });

    store.dispatch(exportFeedbackGroupReport("speaker", "9", "ANN", -1));

    expect(toCSVSpy).toHaveBeenCalledWith([
      [
        "reports.columns.rate",
        "reports.columns.presentation",
        "reports.columns.speakers",
        "reports.columns.critic",
        "reports.columns.note"
      ],
      [5, "Panel", "Joe Doe", "Ann Hill", "great"],
      [2, "Keynote", "Ann Lee", "Bob Ray", "ok"]
    ]);
    expect(downloadFileByContent).toHaveBeenCalledWith(
      "1-speaker-9-feedback-report.csv",
      expect.stringMatching(/^\uFEFF/),
      "text/csv;charset=utf-8"
    );
  });
});
