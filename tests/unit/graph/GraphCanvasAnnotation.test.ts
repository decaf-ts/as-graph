/**
 * @module as-graph/tests/unit/graph/GraphCanvasAnnotation.test
 * @summary P4-13 / UI12 evidence: persisted canvas (sticky-note) annotations.
 * @description Proves the declarative authoring path is first-class, not a
 * UI-only affordance:
 *
 * - `GraphWorkflowDocumentBuilder.addAnnotation` normalises numeric geometry
 *   into a `sticky-note`, derives a unique id, and emits it under
 *   `document.ui.annotations`; full annotations are cloned defensively;
 * - the chainable `GraphFlowBuilder.stickyNote`/`.annotation` produce the same
 *   canonical document as the raw builder path (builder/declarative equivalence);
 * - the canonical serializer round-trips annotations through save/load;
 * - the structural validation gate rejects malformed and duplicate-id notes.
 */
import { ValidationError } from "@decaf-ts/db-decorators";
import {
  GRAPH_CANVAS_ANNOTATION_DEFAULT_SIZE,
  GRAPH_CANVAS_ANNOTATION_TYPE,
  GraphFlowBuilder,
  GraphWorkflowDocumentBuilder,
  assertGraphWorkflowDocumentValid,
  graphCanvasAnnotationCloneOf,
  graphCanvasAnnotationOf,
  graphCanvasAnnotationPatchedOf,
  graphWorkflowAnnotationsOf,
  graphWorkflowDocumentDeserializer,
  graphWorkflowDocumentSerializer,
  isGraphCanvasAnnotation,
} from "../../../src/shared/graph";
import type {
  GraphCanvasAnnotation,
  GraphWorkflowDocument,
} from "../../../src/shared/graph";

function expectValidationError(build: () => unknown, match?: RegExp): void {
  try {
    build();
  } catch (e) {
    expect(e).toBeInstanceOf(ValidationError);
    expect((e as ValidationError).code).toBe(422);
    if (match) expect((e as Error).message).toMatch(match);
    return;
  }
  throw new Error("expected a ValidationError but nothing was thrown");
}

/** A minimal canonical document carrying the provided UI annotations. */
function documentWithAnnotations(
  annotations: unknown[]
): GraphWorkflowDocument {
  return {
    id: "annotated-doc",
    name: "Annotated document",
    inputs: [],
    outputs: [],
    nodes: [],
    edges: [],
    ui: { annotations: annotations as never },
  };
}

function annotationOf(
  overrides: Partial<GraphCanvasAnnotation> = {}
): GraphCanvasAnnotation {
  return {
    id: "note",
    type: GRAPH_CANVAS_ANNOTATION_TYPE,
    text: "Validate the branch conditions",
    position: { x: 10, y: 20 },
    size: { width: 240, height: 150 },
    ...overrides,
  };
}

describe("GraphCanvasAnnotation — normalisation and guards (P4-13 / UI12)", () => {
  it("normalises declarative numeric geometry into a sticky note", () => {
    const annotation = graphCanvasAnnotationOf({
      x: 64,
      y: 48,
      width: 300,
      height: 180,
      text: "Remember the branch conditions",
    });

    expect(annotation).toEqual({
      id: "note",
      type: "sticky-note",
      text: "Remember the branch conditions",
      position: { x: 64, y: 48 },
      size: { width: 300, height: 180 },
    });
  });

  it("applies the default size and an empty text when omitted", () => {
    const annotation = graphCanvasAnnotationOf({});

    expect(annotation.id).toBe("note");
    expect(annotation.type).toBe(GRAPH_CANVAS_ANNOTATION_TYPE);
    expect(annotation.text).toBe("");
    expect(annotation.position).toEqual({ x: 0, y: 0 });
    expect(annotation.size).toEqual(GRAPH_CANVAS_ANNOTATION_DEFAULT_SIZE);
    // The default fill is applied by the renderer, not persisted.
    expect(annotation.color).toBeUndefined();
  });

  it("derives a unique id in the note, note-2, note-3 … sequence", () => {
    expect(graphCanvasAnnotationOf({}, new Set()).id).toBe("note");
    expect(graphCanvasAnnotationOf({}, new Set(["note"])).id).toBe("note-2");
    expect(graphCanvasAnnotationOf({}, new Set(["note", "note-2"])).id).toBe(
      "note-3"
    );
    expect(
      graphCanvasAnnotationOf({ id: "pin" }, new Set(["pin", "pin-2"])).id
    ).toBe("pin-3");
  });

  it("carries an explicit colour and a cloned metadata bag", () => {
    const metadata = { author: "tester" };
    const annotation = graphCanvasAnnotationOf({
      x: 1,
      y: 2,
      color: "#ff0000",
      metadata,
    });

    expect(annotation.color).toBe("#ff0000");
    expect(annotation.metadata).toEqual({ author: "tester" });
    expect(annotation.metadata).not.toBe(metadata);
  });

  it("rejects a non-finite position or non-positive explicit size", () => {
    expectValidationError(
      () => graphCanvasAnnotationOf({ position: { x: NaN, y: 0 } }),
      /finite position and a positive size/
    );
    expectValidationError(
      () => graphCanvasAnnotationOf({ size: { width: 0, height: 10 } }),
      /finite position and a positive size/
    );
  });

  it("guards well-formed annotations and rejects malformed ones", () => {
    expect(isGraphCanvasAnnotation(annotationOf())).toBe(true);
    expect(isGraphCanvasAnnotation(null)).toBe(false);
    expect(isGraphCanvasAnnotation([])).toBe(false);
    expect(isGraphCanvasAnnotation(annotationOf({ id: "" }))).toBe(false);
    expect(isGraphCanvasAnnotation({ ...annotationOf(), type: "shape" })).toBe(
      false
    );
    expect(
      isGraphCanvasAnnotation({
        ...annotationOf(),
        position: { x: 0, y: Infinity },
      })
    ).toBe(false);
    expect(
      isGraphCanvasAnnotation({
        ...annotationOf(),
        size: { width: -1, height: 10 },
      })
    ).toBe(false);
  });

  it("clones without sharing mutable geometry", () => {
    const original = annotationOf({ metadata: { pinned: true } });
    const clone = graphCanvasAnnotationCloneOf(original);

    clone.position.x = 999;
    clone.metadata = { pinned: false };

    expect(original.position.x).toBe(10);
    expect(original.metadata).toEqual({ pinned: true });
  });

  it("patches text, colour and position, and rejects an invalid size", () => {
    const patched = graphCanvasAnnotationPatchedOf(annotationOf(), {
      text: "updated",
      color: "#00ff00",
      position: { x: 7, y: 8 },
      size: { width: 100, height: 80 },
    });

    expect(patched).toEqual({
      ...annotationOf(),
      text: "updated",
      color: "#00ff00",
      position: { x: 7, y: 8 },
      size: { width: 100, height: 80 },
    });

    expectValidationError(
      () =>
        graphCanvasAnnotationPatchedOf(annotationOf(), {
          size: { width: 0, height: 10 },
        }),
      /patch produced an invalid annotation/
    );
  });
});

describe("GraphWorkflowDocumentBuilder — annotations (P4-13 / UI12)", () => {
  it("emits a normalised note under document.ui.annotations", () => {
    const builder = new GraphWorkflowDocumentBuilder("doc", "Doc");
    const stored = builder.addAnnotation({
      x: 12,
      y: 34,
      width: 200,
      height: 120,
      text: "hello",
    });

    expect(stored).toEqual({
      id: "note",
      type: "sticky-note",
      text: "hello",
      position: { x: 12, y: 34 },
      size: { width: 200, height: 120 },
    });

    const document = builder.build();
    expect(document.ui).toEqual({ annotations: [stored] });
    expect(graphWorkflowAnnotationsOf(document)).toEqual([stored]);
  });

  it("derives unique ids across successive declarative additions", () => {
    const builder = new GraphWorkflowDocumentBuilder("doc", "Doc");
    builder.addAnnotation({ x: 0, y: 0 });
    builder.addAnnotation({ x: 10, y: 10 });
    builder.addAnnotation({ x: 20, y: 20 });
    const document = builder.build();

    expect(document.ui?.annotations?.map((entry) => entry.id)).toEqual([
      "note",
      "note-2",
      "note-3",
    ]);
  });

  it("clones a full annotation so the caller cannot mutate the document", () => {
    const source = annotationOf({ metadata: { pinned: true } });
    const builder = new GraphWorkflowDocumentBuilder("doc", "Doc");
    const stored = builder.addAnnotation(source);

    expect(stored).toEqual(annotationOf({ metadata: { pinned: true } }));

    source.position.x = 999;
    source.metadata = { pinned: false };

    const [fromBuilder] = builder.getAnnotations();
    expect(fromBuilder.position.x).toBe(10);
    expect(fromBuilder.metadata).toEqual({ pinned: true });
    expect(fromBuilder.text).toBe("Validate the branch conditions");
  });

  it("build() returns an independent copy of the annotations", () => {
    const builder = new GraphWorkflowDocumentBuilder("doc", "Doc");
    builder.addAnnotation({ x: 1, y: 2, text: "persisted" });
    const document = builder.build();
    document.ui!.annotations![0].position.x = 999;

    expect(builder.getAnnotations()[0].position.x).toBe(1);
  });

  it("rejects a second annotation with the same explicit id", () => {
    expectValidationError(
      () => {
        const builder = new GraphWorkflowDocumentBuilder("doc", "Doc");
        builder.addAnnotation(annotationOf({ id: "shared" }));
        builder.addAnnotation(annotationOf({ id: "shared" }));
      },
      /already exists on the document/
    );
  });

  it("patches an existing note and rejects an unknown id", () => {
    const builder = new GraphWorkflowDocumentBuilder("doc", "Doc");
    builder.addAnnotation({ id: "note-1", x: 1, y: 2, text: "before" });
    builder.patchAnnotation("note-1", { text: "after", position: { x: 5, y: 6 } });

    expect(builder.getAnnotations()[0]).toEqual({
      ...annotationOf({ id: "note-1" }),
      text: "after",
      position: { x: 5, y: 6 },
      size: { width: 240, height: 150 },
    });
    expectValidationError(
      () => builder.patchAnnotation("ghost", { text: "x" }),
      /not part of the document/
    );
  });

  it("removes a note, deleting the annotations bag when the last one goes", () => {
    const builder = new GraphWorkflowDocumentBuilder("doc", "Doc");
    builder.addAnnotation({ id: "a", x: 0, y: 0 });
    builder.addAnnotation({ id: "b", x: 0, y: 0 });

    builder.removeAnnotation("a");
    expect(builder.getAnnotations().map((entry) => entry.id)).toEqual(["b"]);

    builder.removeAnnotation("b");
    expect(builder.build().ui?.annotations).toBeUndefined();
    expectValidationError(
      () => builder.removeAnnotation("b"),
      /not part of the document/
    );
  });
});

describe("GraphFlowBuilder — declarative annotation equivalence (P4-13)", () => {
  it("stickyNote produces the same document as the raw builder path", () => {
    const flowDocument = new GraphFlowBuilder("doc", "Doc")
      .stickyNote("Remember to validate the branch conditions", {
        x: 64,
        y: 48,
        width: 240,
        height: 150,
      })
      .build();

    const rawBuilder = new GraphWorkflowDocumentBuilder("doc", "Doc");
    rawBuilder.addAnnotation({
      type: GRAPH_CANVAS_ANNOTATION_TYPE,
      text: "Remember to validate the branch conditions",
      x: 64,
      y: 48,
      width: 240,
      height: 150,
    });
    const builderDocument = rawBuilder.build();

    expect(flowDocument).toEqual(builderDocument);
    expect(flowDocument.ui?.annotations).toHaveLength(1);
  });

  it("annotation(full) and stickyNote(text, options) emit the same note", () => {
    const viaAnnotation = new GraphFlowBuilder("doc", "Doc")
      .annotation(annotationOf({ text: "same note" }))
      .build();
    const viaStickyNote = new GraphFlowBuilder("doc", "Doc")
      .stickyNote("same note", { id: "note", x: 10, y: 20 })
      .build();

    expect(viaStickyNote.ui).toEqual(viaAnnotation.ui);
  });

  it("never creates an executable node or edge for a note", () => {
    const document = new GraphFlowBuilder("doc", "Doc")
      .stickyNote("canvas only", { x: 0, y: 0 })
      .build();

    expect(document.nodes).toEqual([]);
    expect(document.edges).toEqual([]);
    expect(document.ui?.annotations).toHaveLength(1);
  });
});

describe("annotation document round-trip (P4-13 / UI12)", () => {
  function annotatedDocument(): GraphWorkflowDocument {
    const builder = new GraphWorkflowDocumentBuilder("round-trip", "Round trip");
    builder.addAnnotation({
      id: "note-1",
      x: 10,
      y: 20,
      width: 240,
      height: 150,
      text: "first",
      color: "#fde68a",
      metadata: { author: "tester" },
    });
    builder.addAnnotation({ id: "note-2", x: 40, y: 60, text: "second" });
    return builder.build();
  }

  it("survives serialize → deserialize with annotations intact", () => {
    const document = annotatedDocument();
    const restored = graphWorkflowDocumentDeserializer(
      graphWorkflowDocumentSerializer(document)
    );

    expect(restored.ui?.annotations).toEqual(document.ui?.annotations);
    expect(graphWorkflowAnnotationsOf(restored)).toEqual(
      graphWorkflowAnnotationsOf(document)
    );
  });

  it("round-trips through a plain JSON string (save/load)", () => {
    const document = annotatedDocument();
    const restored = graphWorkflowDocumentDeserializer(JSON.stringify(document));

    expect(restored).toEqual(document);
  });
});

describe("annotation validation gate (P4-13 / UI12)", () => {
  it("accepts well-formed annotations", () => {
    expect(() =>
      assertGraphWorkflowDocumentValid(
        documentWithAnnotations([annotationOf(), annotationOf({ id: "note-2" })])
      )
    ).not.toThrow();
  });

  it("rejects a malformed annotation", () => {
    expectValidationError(
      () =>
        assertGraphWorkflowDocumentValid(
          documentWithAnnotations([
            { id: "broken", type: "sticky-note", text: "no geometry" },
          ])
        ),
      /malformed canvas annotation/
    );
  });

  it("rejects duplicate annotation ids", () => {
    expectValidationError(
      () =>
        assertGraphWorkflowDocumentValid(
          documentWithAnnotations([annotationOf(), annotationOf()])
        ),
      /annotation id 'note'.*unique/
    );
  });

  it("rejects a non-array annotations bag", () => {
    expectValidationError(
      () => assertGraphWorkflowDocumentValid(documentWithAnnotations({})),
      /must be an array/
    );
  });
});
