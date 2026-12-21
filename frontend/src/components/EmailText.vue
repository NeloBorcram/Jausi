<script lang="ts">
import { defineComponent, h } from "vue";

/**
 * An e-mail address that may break after "@" and before dots except the last one (<wbr>), so a long address
 * wraps at natural places and keeps the last domain part ("example.org") together. The text itself stays unchanged.
 */
export default defineComponent({
  name: "EmailText",
  props: { value: { type: String, default: "" } },
  setup(props) {
    return () =>
      h(
        "span",
        props.value
          .split(/(?<=@)|(?=\.(?=.*\.))/)
          .flatMap((part, i) => (i > 0 ? [h("wbr"), part] : [part])),
      );
  },
});
</script>
