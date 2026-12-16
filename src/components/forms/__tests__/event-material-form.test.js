import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import EventMaterialForm from "../event-material-form";

// jsdom does not implement scrollIntoView; polyfill so the errors effect
// (which calls scrollToError -> firstNode.scrollIntoView) does not throw.
window.HTMLElement.prototype.scrollIntoView = jest.fn();

jest.mock("i18n-react/dist/i18n-react", () => ({
  __esModule: true,
  default: { translate: (key) => key }
}));

jest.mock(
  "openstack-uicore-foundation/lib/components/inputs/editor-input-v3",
  () => ({
    __esModule: true,
    default: ({ id, value }) => <div data-testid={id}>{value}</div>
  })
);

// Stand-in for uicore's V4 input. Like the real one, it offers Remove on a
// completed file only when onRemove is passed, and offers a new upload only
// while value is empty (maxFiles = 1).
function mockUploadInputV4({ id, value, onUploadComplete, onRemove }) {
  return (
    <div
      data-testid={`upload-input-${id}`}
      data-files={(value || []).map((f) => f.filename).join(",")}
    >
      {value?.length === 0 && (
        <button
          type="button"
          data-testid={`trigger-upload-${id}`}
          onClick={() =>
            onUploadComplete({ path: "upload/slides/", name: "new-slide.pdf" })
          }
        >
          Upload
        </button>
      )}
      {value?.length > 0 && onRemove && (
        <button
          type="button"
          data-testid={`remove-file-${id}`}
          onClick={() => onRemove(value[0])}
        >
          Remove
        </button>
      )}
    </div>
  );
}

jest.mock(
  "openstack-uicore-foundation/lib/components/inputs/upload-input-v4",
  () => ({ __esModule: true, default: mockUploadInputV4 })
);

const EVENT = {
  title: "Event Title",
  description: "Event description",
  type: { allowed_media_upload_types: [] }
};

const populatedEntity = {
  id: 5,
  class_name: "PresentationLink",
  name: "Existing Material",
  description: "Existing description",
  link: "https://example.com/existing",
  display_on_site: false
};

const defaultEntity = {
  id: 0,
  class_name: "",
  name: "",
  description: "",
  link: "",
  display_on_site: false
};

const renderForm = (entity) =>
  render(
    <EventMaterialForm
      entity={entity}
      errors={{}}
      event={EVENT}
      onSubmit={jest.fn()}
    />
  );

describe("EventMaterialForm", () => {
  it("resets stale entity state when switching from an existing material to a new/default one", () => {
    const { rerender } = renderForm(populatedEntity);

    expect(screen.getByDisplayValue("Existing Material")).toBeInTheDocument();
    expect(screen.getByTestId("description")).toHaveTextContent(
      "Existing description"
    );

    rerender(
      <EventMaterialForm
        entity={defaultEntity}
        errors={{}}
        event={EVENT}
        onSubmit={jest.fn()}
      />
    );

    expect(
      screen.queryByDisplayValue("Existing Material")
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("description")).toHaveTextContent("");
  });

  it("does not prefill a new material's name/description from the event", () => {
    const { rerender } = renderForm(populatedEntity);

    rerender(
      <EventMaterialForm
        entity={defaultEntity}
        errors={{}}
        event={EVENT}
        onSubmit={jest.fn()}
      />
    );

    expect(screen.queryByDisplayValue("Event Title")).not.toBeInTheDocument();
    expect(screen.getByTestId("description")).not.toHaveTextContent(
      "Event description"
    );
  });

  it("keeps user edits and shows the error when a validation errors prop arrives", () => {
    const entity = { ...populatedEntity };
    const { rerender } = render(
      <EventMaterialForm
        entity={entity}
        errors={{}}
        event={EVENT}
        onSubmit={jest.fn()}
      />
    );

    fireEvent.change(screen.getByDisplayValue("Existing Material"), {
      target: { value: "Edited Material" }
    });
    expect(screen.getByDisplayValue("Edited Material")).toBeInTheDocument();

    // same entity reference, new errors object - mirrors the reducer's
    // VALIDATE case, which preserves state.entity and replaces errors
    rerender(
      <EventMaterialForm
        entity={entity}
        errors={{ name: "name is required" }}
        event={EVENT}
        onSubmit={jest.fn()}
      />
    );

    expect(screen.getByDisplayValue("Edited Material")).toBeInTheDocument();
    expect(screen.getByText("name is required")).toBeInTheDocument();
  });

  describe("slide file upload (V4)", () => {
    const newSlide = {
      ...defaultEntity,
      class_name: "PresentationSlide",
      name: "New Slide"
    };

    // shape after RECEIVE_EVENT_MATERIAL: the file URL moved from link to file_link
    const existingSlide = {
      ...defaultEntity,
      id: 24923,
      class_name: "PresentationSlide",
      name: "Existing Slide",
      link: "",
      has_file: true,
      file_link: "https://cdn.example.com/slides/old-slide.pdf",
      private_url: "https://cdn.example.com/slides/old-slide.pdf",
      filename: "old-slide.pdf",
      filepath: ""
    };

    beforeEach(() => {
      window.FILE_UPLOAD_USE_V4 = "true";
    });

    afterEach(() => {
      delete window.FILE_UPLOAD_USE_V4;
    });

    it("lets the user remove an uploaded slide and upload another one", () => {
      renderForm(newSlide);

      fireEvent.click(screen.getByTestId("trigger-upload-slide"));
      expect(screen.getByTestId("upload-input-slide")).toHaveAttribute(
        "data-files",
        "new-slide.pdf"
      );

      fireEvent.click(screen.getByTestId("remove-file-slide"));

      expect(screen.getByTestId("upload-input-slide")).toHaveAttribute(
        "data-files",
        ""
      );
      expect(screen.getByTestId("trigger-upload-slide")).toBeInTheDocument();
    });

    it("submits the new file, without a link, after replacing the file of an existing slide", () => {
      const onSubmit = jest.fn();
      render(
        <EventMaterialForm
          entity={existingSlide}
          errors={{}}
          event={EVENT}
          onSubmit={onSubmit}
        />
      );

      fireEvent.click(screen.getByTestId("remove-file-slide"));
      fireEvent.click(screen.getByTestId("trigger-upload-slide"));
      fireEvent.click(screen.getByDisplayValue("general.save"));

      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 24923,
          filepath: "upload/slides/new-slide.pdf",
          filename: "new-slide.pdf",
          file_link: "",
          link: ""
        })
      );
    });
  });
});
