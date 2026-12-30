import React, { forwardRef } from "react";
import { TextInput, type TextInputProps } from "react-native";
import { useGrowingTextInput } from "../../hooks/useGrowingTextInput";

type Props = Omit<TextInputProps, "multiline" | "value" | "onContentSizeChange" | "scrollEnabled"> & {
  value: string;
  /** Height of one line of text; also the field's height while it is empty. */
  line?: number;
  /** Lines shown before the field scrolls inside itself. */
  lines?: number;
};

/**
 * A message field that shows every line of what is typed, like the comment box
 * on a post: it grows a line at a time up to `lines`, then scrolls. A one-line
 * TextInput pushed the start of anything longer out of view.
 *
 * Give the box around it a minHeight (never a height) and its own padding. The
 * return key adds a line; pass `submitBehavior="submit"` where it should send.
 */
const GrowingInput = forwardRef<TextInput, Props>(function GrowingInput({ value, line = 20, lines = 5, style, ...props }, ref) {
  const grow = useGrowingTextInput(value, line, line * lines);
  return (
    <TextInput
      {...props}
      ref={ref}
      value={value}
      multiline
      onContentSizeChange={grow.onContentSizeChange}
      scrollEnabled={grow.scrollEnabled}
      style={[style, { lineHeight: line, paddingVertical: 0, includeFontPadding: false, textAlignVertical: "center" }, grow.sizeStyle()]}
    />
  );
});

export default GrowingInput;
