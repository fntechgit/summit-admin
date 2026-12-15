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
  exportSmartSpeakerReport,
  getRoomManifestReport,
  getSmartSpeakerReport,
  RECEIVE_ROOM_MANIFEST_REPORT,
  RECEIVE_SMART_SPEAKER_REPORT,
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

  describe("smart speaker report", () => {
    // answers each summit-api route the report calls, and records what it sent
    const mockRoutes = (routes) => {
      const sent = [];
      getRequest.mockImplementation(
        (requestAC, receiveAC, endpoint) => (params) => () => {
          const route = endpoint.split("/").pop();
          sent.push({ route, params });
          return routes[route](params);
        }
      );
      return sent;
    };
    const page = (data, extra = {}) =>
      Promise.resolve({
        response: {
          current_page: 1,
          last_page: 1,
          total: data.length,
          data,
          ...extra
        }
      });

    it("asks only for what the shown columns need, then looks up paid tickets and presentations for the loaded speakers", async () => {
      const sent = mockRoutes({
        speakers: () =>
          page([
            {
              id: 1,
              first_name: "Ann",
              last_name: "Lee",
              email: "ann@test.com",
              member_id: 11,
              all_presentations: [100],
              all_moderated_presentations: [101]
            },
            {
              id: 2,
              first_name: "Bo",
              last_name: "Kim",
              email: "bo@test.com",
              member_id: null,
              all_presentations: [],
              all_moderated_presentations: [100]
            }
          ]),
        attendees: () =>
          page([
            { id: 5, member_id: 11, email: "a@x.com", ticket_types: [] },
            { id: 6, member_id: null, email: "BO@test.com", ticket_types: [{}] }
          ]),
        events: () =>
          page([
            { id: 100, title: "Keynote" },
            { id: 101, title: "Panel" }
          ])
      });
      const store = mockStore({
        currentSummitState: { currentSummit: { id: 1 } }
      });

      await store.dispatch(
        getSmartSpeakerReport(
          "ann",
          [3],
          [7],
          ["accepted", "rejected"],
          true,
          ["email", "presentations", "confirmed"],
          2,
          50,
          "full_name",
          -1
        )
      );

      expect(sent.map((s) => s.route)).toEqual([
        "speakers",
        "attendees",
        "events"
      ]);
      expect(sent[0].params).toEqual({
        "filter[]": [
          "last_name=@ann,email=@ann,presentations_title=@ann",
          "presentations_track_id==3",
          "presentations_selection_plan_id==7",
          "has_accepted_presentations==true,has_rejected_presentations==true",
          "has_published_presentations==true"
        ],
        relations:
          "all_presentations,all_moderated_presentations,summit_assistance",
        fields: "id,first_name,last_name,email,member_id",
        order: "-full_name,+id",
        page: 2,
        per_page: 50,
        access_token: "TOKEN"
      });
      expect(sent[1].params).toMatchObject({
        "filter[]": ["member_id==11,email==bo@test.com"],
        relations: "ticket_types",
        fields: "id,member_id,email"
      });
      expect(sent[2].params).toMatchObject({
        "filter[]": ["id==100||101"],
        relations: "none",
        fields: "id,title"
      });
      const receive = store
        .getActions()
        .find((a) => a.type === RECEIVE_SMART_SPEAKER_REPORT);
      expect(
        receive.payload.response.data.map((s) => ({
          id: s.id,
          registered: s.registered,
          presentations: s.presentations.map((p) => p.title),
          moderated: s.moderatedPresentations.map((p) => p.title)
        }))
      ).toEqual([
        {
          id: 1,
          registered: false,
          presentations: ["Keynote"],
          moderated: ["Panel"]
        },
        { id: 2, registered: true, presentations: [], moderated: ["Keynote"] }
      ]);
    });

    it("keeps the rows with a blank registration when its lookup fails, and keeps rejected speakers when only on schedule", async () => {
      const sent = mockRoutes({
        speakers: () =>
          page([
            {
              id: 1,
              first_name: "Ann",
              last_name: "Lee",
              member_id: 11,
              all_presentations: [100],
              all_moderated_presentations: []
            }
          ]),
        attendees: () => Promise.reject(new Error("500"))
      });
      const store = mockStore({
        currentSummitState: { currentSummit: { id: 1 } }
      });

      await store.dispatch(
        getSmartSpeakerReport("", [], [], ["rejected"], true)
      );

      // no presentation column shown, so no presentations lookup
      expect(sent.map((s) => s.route)).toEqual(["speakers", "attendees"]);
      expect(sent[0].params["filter[]"]).toEqual([
        "has_rejected_presentations==true"
      ]);
      const receive = store
        .getActions()
        .find((a) => a.type === RECEIVE_SMART_SPEAKER_REPORT);
      expect(receive.payload.response.data).toEqual([
        expect.objectContaining({ id: 1, registered: undefined })
      ]);
    });

    it("blanks only a failed lookup chunk's speakers, warns once, and keeps a literal + in emails", async () => {
      // 51 speakers with a member make two attendee chunks; the second also holds a member-less one
      const speakers = Array.from({ length: 51 }, (_, i) => i + 1).map(
        (id) => ({
          id,
          member_id: id,
          all_presentations: [],
          all_moderated_presentations: []
        })
      );
      const sent = mockRoutes({
        speakers: () =>
          page([
            ...speakers,
            {
              id: 52,
              email: "bo+cfp@test.com",
              all_presentations: [],
              all_moderated_presentations: []
            }
          ]),
        attendees: (params) =>
          params["filter[]"][0].startsWith("member_id==1||")
            ? page([{ member_id: 1, email: "a@test.com", ticket_types: [5] }])
            : Promise.reject(new Error("500"))
      });
      const store = mockStore({
        currentSummitState: { currentSummit: { id: 1 } }
      });

      await store.dispatch(getSmartSpeakerReport());

      expect(sent.filter((s) => s.route === "attendees")[1].params).toEqual(
        expect.objectContaining({
          "filter[]": ["member_id==51,email==bo%2Bcfp@test.com"]
        })
      );
      const rows = store
        .getActions()
        .find((a) => a.type === RECEIVE_SMART_SPEAKER_REPORT).payload
        .response.data;
      expect(rows.map((r) => r.registered)).toEqual([
        true,
        ...Array(49).fill(false),
        undefined,
        undefined
      ]);
      expect(
        store.getActions().filter((a) => a.type === "SET_SNACKBAR_MESSAGE")
      ).toEqual([
        expect.objectContaining({
          payload: expect.objectContaining({
            html: "reports.speaker_details_incomplete",
            type: "warning"
          })
        })
      ]);
    });

    it("adds no incomplete warning for an auth error, which shows its own", async () => {
      mockRoutes({
        speakers: () =>
          page([
            {
              id: 1,
              member_id: 11,
              all_presentations: [],
              all_moderated_presentations: []
            }
          ]),
        // eslint-disable-next-line prefer-promise-reject-errors
        attendees: () => Promise.reject({ err: { status: 403 } })
      });
      const store = mockStore({
        currentSummitState: { currentSummit: { id: 1 } }
      });

      await store.dispatch(getSmartSpeakerReport());

      expect(
        store.getActions().filter((a) => a.type === "SET_SNACKBAR_MESSAGE")
      ).toEqual([]);
    });

    it("clears the rows when the speakers fail to load", async () => {
      mockRoutes({ speakers: () => Promise.reject(new Error("500")) });
      const store = mockStore({
        currentSummitState: { currentSummit: { id: 1 } }
      });

      await store.dispatch(getSmartSpeakerReport("ann"));

      expect(store.getActions().slice(-2)).toEqual([
        {
          type: RECEIVE_SMART_SPEAKER_REPORT,
          payload: { response: { current_page: 1, total: 0, data: [] } }
        },
        expect.objectContaining({ type: STOP_LOADING })
      ]);
    });

    it("exports every page with the fixed and shown columns, as the old report wrote them", async () => {
      const toCSVSpy = jest.spyOn(methods, "toCSV");
      const sent = mockRoutes({
        speakers: (params) =>
          params.page === 1
            ? page(
                [
                  {
                    id: 1,
                    first_name: "Ann",
                    last_name: "Lee",
                    member_id: 11,
                    company: "",
                    title: "",
                    affiliations: [
                      {
                        is_current: true,
                        job_title: "CTO",
                        organization: { name: "Acme" }
                      },
                      {
                        is_current: false,
                        job_title: "Dev",
                        organization: { name: "Old" }
                      }
                    ],
                    all_presentations: [100, 102],
                    all_moderated_presentations: []
                  }
                ],
                { last_page: 2 }
              )
            : page([
                {
                  id: 2,
                  first_name: "Bo",
                  last_name: "Kim",
                  member_id: 12,
                  company: "Kim Co",
                  title: "Host",
                  affiliations: [],
                  all_presentations: [],
                  all_moderated_presentations: [101]
                }
              ]),
        attendees: () =>
          page([{ id: 6, member_id: 12, ticket_types: [{ type_id: 1 }] }]),
        events: () =>
          page([
            {
              id: 100,
              title: "Keynote",
              selection_plan_id: 5,
              status: "Accepted",
              is_published: true
            },
            {
              id: 102,
              title: "Demo",
              selection_plan_id: 5,
              status: "Not Submitted",
              is_published: false
            },
            {
              id: 101,
              title: "Panel",
              selection_plan_id: 6,
              status: "Received",
              is_published: false
            }
          ])
      });
      const store = mockStore({
        currentSummitState: {
          currentSummit: {
            id: 1,
            selection_plans: [
              { id: 5, name: "CFP" },
              { id: 6, name: "Panels" }
            ]
          }
        },
        smartSpeakerReportState: {
          term: "",
          trackIds: [],
          selectionPlanIds: [],
          selectionStatuses: [],
          onlyPublished: false,
          columns: [
            "submission_status",
            "company",
            "presentations",
            "job_title",
            "selection_plan"
          ],
          order: "id",
          orderDir: 1
        }
      });

      await store.dispatch(exportSmartSpeakerReport());

      expect(sent.find((s) => s.route === "events").params).toMatchObject({
        "filter[]": ["id==100||102||101"],
        fields: "id,title,selection_plan_id,status,is_published"
      });
      expect(toCSVSpy).toHaveBeenCalledWith([
        [
          "reports.columns.id",
          "reports.columns.speaker_name",
          "reports.columns.role",
          "reports.columns.registered",
          "reports.columns.company",
          "reports.columns.job_title",
          "reports.columns.presentations",
          "reports.columns.selection_plan",
          "reports.columns.submission_status"
        ],
        [
          1,
          "Ann Lee",
          "reports.roles.speaker",
          "No",
          "Acme",
          "CTO",
          "Keynote, Demo",
          "CFP",
          "accepted (100), nonreceived (102)"
        ],
        [
          2,
          "Bo Kim",
          "reports.roles.moderator",
          "Yes",
          "Kim Co",
          "Host",
          "Panel",
          "",
          ""
        ]
      ]);
      expect(downloadFileByContent).toHaveBeenCalledWith(
        "1-speaker-report.csv",
        expect.stringMatching(/^\uFEFF/),
        "text/csv;charset=utf-8"
      );
    });
  });
});
