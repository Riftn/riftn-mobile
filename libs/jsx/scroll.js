// Match native component identities so unrelated views and gesture props stay intact.
let scrollTypes;

function scrollProps(type, props) {
  if (!type || !props) return props;
  if (!scrollTypes) {
    // Native modules can themselves create JSX during initialization.
    scrollTypes = new Set();
    const { ScrollView, FlatList, SectionList, Animated } = require("react-native");
    scrollTypes.add(ScrollView).add(FlatList).add(SectionList);
    if (Animated) scrollTypes.add(Animated.ScrollView).add(Animated.FlatList).add(Animated.SectionList);
  }
  if (!scrollTypes.has(type)) return props;
  if (props.showsVerticalScrollIndicator === false && props.showsHorizontalScrollIndicator === false) {
    return props;
  }
  return { ...props, showsVerticalScrollIndicator: false, showsHorizontalScrollIndicator: false };
}

module.exports = { scrollProps };
