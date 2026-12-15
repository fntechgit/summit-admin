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
  exportRoomManifestReport,
  exportSmartPresentationReport,
  getRoomManifestReport,
  getSmartPresentationReport,
  getSmartPresentationTrackCounts,
  RECEIVE_ROOM_MANIFEST_REPORT,
  RECEIVE_SMART_PRESENTATION_REPORT,
  RECEIVE_SMART_PRESENTATION_TRACK_COUNTS,
  REQUEST_ROOM_MANIFEST_REPORT,
  REQUEST_SMART_PRESENTATION_REPORT,
  REQUEST_SMART_PRESENTATION_TRACK_COUNTS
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

  it("asks only for the shown columns' data with the report's filters and drops a superseded call's late response", async () => {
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
    const stalePromise = store.dispatch(getSmartPresentationReport());
    expect(store.getActions()).toEqual([
      expect.objectContaining({ type: START_LOADING }),
      expect.objectContaining({
        type: REQUEST_SMART_PRESENTATION_REPORT,
        payload: expect.objectContaining({ columns: ["track"], summitId: 1 })
      })
    ]);
    await flushPromises();

    await store.dispatch(
      getSmartPresentationReport(
        "ann",
        [3, 4],
        "0",
        "not_received",
        ["speakers", "speaker_companies", "created"],
        2,
        50,
        "created",
        -1
      )
    );
    releaseStale();
    await stalePromise;
    await flushPromises();

    expect(sentParams[0]).toMatchObject({
      "filter[]": ["class_name==Presentation"],
      expand: "track",
      relations: "none,track.none",
      fields: "id,title,track.name",
      order: "+id"
    });
    expect(sentParams[1]).toMatchObject({
      "filter[]": [
        "class_name==Presentation",
        "track_id==3||4",
        "published==0",
        "submission_status==NonReceived",
        "title=@ann,abstract=@ann,speaker=@ann,speaker_email=@ann"
      ],
      expand:
        "speakers,speakers.affiliations.organization,moderator,moderator.affiliations.organization",
      relations: "none,speakers.affiliations,moderator.affiliations",
      fields:
        "id,title,created,speakers.first_name,speakers.last_name,speakers.company,moderator.first_name,moderator.last_name,moderator.company",
      order: "-created",
      page: 2,
      per_page: 50
    });
    const actions = store.getActions();
    const receives = actions.filter(
      (a) => a.type === RECEIVE_SMART_PRESENTATION_REPORT
    );
    expect(receives).toHaveLength(1);
    expect(receives[0].payload.response.data).toEqual([{ id: "fresh" }]);
    expect(actions[actions.length - 1].type).toBe(STOP_LOADING);
  });

  it("clears the rows when the presentation report fails to load", async () => {
    getRequest.mockImplementation(
      () => () => () => Promise.reject(new Error("500"))
    );
    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } }
    });

    await store.dispatch(getSmartPresentationReport("ann"));

    const actions = store.getActions();
    expect(actions.slice(-2)).toEqual([
      {
        type: RECEIVE_SMART_PRESENTATION_REPORT,
        payload: { response: { current_page: 1, total: 0, data: [] } }
      },
      expect.objectContaining({ type: STOP_LOADING })
    ]);
  });

  it("loads every matching presentation's track for the counts, starts loading before the token resolves and drops a superseded call's late response", async () => {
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
    const stalePromise = store.dispatch(getSmartPresentationTrackCounts());
    expect(store.getActions().map((a) => a.type)).toEqual([
      START_LOADING,
      REQUEST_SMART_PRESENTATION_TRACK_COUNTS
    ]);
    await flushPromises();

    await store.dispatch(
      getSmartPresentationTrackCounts("", [], "1", "received")
    );
    releaseStale();
    await stalePromise;
    await flushPromises();

    expect(sentParams[1]).toMatchObject({
      "filter[]": [
        "class_name==Presentation",
        "published==1",
        "status==Received"
      ],
      relations: "none",
      fields: "id,track_id"
    });
    const actions = store.getActions();
    const receives = actions.filter(
      (a) => a.type === RECEIVE_SMART_PRESENTATION_TRACK_COUNTS
    );
    expect(receives).toHaveLength(1);
    expect(receives[0].payload.events).toEqual([
      { id: "fresh-1" },
      { id: "fresh-2" }
    ]);
    expect(actions[actions.length - 1].type).toBe(STOP_LOADING);
  });

  it("exports every page with the shown columns as plain text", async () => {
    const toCSVSpy = jest.spyOn(methods, "toCSV");
    getRequest.mockImplementation(
      () => (params) => () =>
        Promise.resolve({
          response: {
            last_page: 2,
            data:
              params.page === 1
                ? [
                    {
                      id: 1,
                      title: "Keynote",
                      description: "<p>Big &amp; bold</p>",
                      speakers: [
                        {
                          first_name: "Ann",
                          last_name: "Lee",
                          email: "ann@test.com"
                        }
                      ],
                      moderator: {
                        first_name: "Bo",
                        last_name: "Kim",
                        email: "bo@test.com"
                      },
                      media_uploads: [
                        {
                          filename: "deck.pdf",
                          media_upload_type: { name: "Slides" }
                        }
                      ]
                    }
                  ]
                : [{ id: 2, title: "Panel" }]
          }
        })
    );

    const store = mockStore({
      currentSummitState: { currentSummit: { id: 1 } },
      smartPresentationReportState: {
        term: "",
        trackIds: [],
        published: "",
        status: "",
        columns: ["materials", "abstract", "speaker_emails"],
        order: "id",
        orderDir: 1
      }
    });

    await store.dispatch(exportSmartPresentationReport());

    // in the report's column order, not the selection order
    expect(toCSVSpy).toHaveBeenCalledWith([
      [
        "reports.columns.event_id",
        "reports.columns.title",
        "reports.columns.abstract",
        "reports.columns.speaker_emails",
        "reports.columns.all_materials"
      ],
      [
        1,
        "Keynote",
        "Big & bold",
        "Ann Lee (ann@test.com), Bo Kim (bo@test.com)",
        "deck.pdf (Slides)"
      ],
      [2, "Panel", "", "", ""]
    ]);
    expect(downloadFileByContent).toHaveBeenCalledWith(
      "1-presentation-report.csv",
      expect.stringMatching(/^\uFEFF/),
      "text/csv;charset=utf-8"
    );
  });
});
