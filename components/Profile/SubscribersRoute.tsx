import { TAB_BAR_PAGE_END } from "../../navigation/tabBarPageEnd";
import { DIGITAL_PURCHASES_ENABLED } from "../../config/storefront";
import React, { useCallback, useEffect, useState } from "react";
import { type NativeSyntheticEvent, type NativeScrollEvent } from "react-native";
import PlanCard from "../Subscription/PlanCard";
import PlanFormSheet from "../Subscription/PlanFormSheet";
import { KitButton } from "../page/PageKit";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { getPlans, type SubscriptionPlan } from "../../services/subscription.service";
import ProfileEmptyState from "./ProfileEmptyState";
import { PlansLoading, ProfileTabError } from "./ProfileTabNote";
import { PaneAnimatedFlatList } from "./profilePaneScroll";
import { ProfileHeaderBleed } from "./profileHeaderBleed";
import { errorLine } from "../../libs/friendly-error";

interface SubscribersRouteProps {
  address?: string;
  isOwnProfile?: boolean;
  listHeader?: React.ReactElement | null;
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
}

const NO_PLANS: SubscriptionPlan[] = [];

const SubscribersRoute: React.FC<SubscribersRouteProps> = ({ address, isOwnProfile, listHeader, onScroll }) => {
  const { t } = useTranslation();
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);

  const fetchPlans = useCallback(async () => {
    if (!address) return;
    setLoading(true);
    setError(null);
    try {
      const result = await getPlans(address);
      setPlans(result);
    } catch (e: any) {
      setError(errorLine(e, t("subscriptions.loadPlansFailed")));
    } finally {
      setLoading(false);
    }
  }, [address, t]);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  const handlePlanSuccess = useCallback((plan: SubscriptionPlan) => {
    setPlans(prev => {
      const exists = prev.findIndex(p => (p._id || p.id) === (plan._id || plan.id));
      if (exists >= 0) {
        const next = [...prev];
        next[exists] = plan;
        return next;
      }
      return [plan, ...prev];
    });
  }, []);

  const handleEditPress = useCallback((plan: SubscriptionPlan) => {
    setEditingPlan(plan);
    setShowForm(true);
  }, []);

  const handleCreatePress = useCallback(() => {
    setEditingPlan(null);
    setShowForm(true);
  }, []);

  const renderItem = useCallback(
    ({ item }: { item: SubscriptionPlan }) => (
      <PlanCard
        plan={item}
        isOwner={isOwnProfile}
        onPlanChange={handlePlanSuccess}
        onEdit={isOwnProfile ? () => handleEditPress(item) : undefined}
      />
    ),
    [isOwnProfile, handleEditPress, handlePlanSuccess],
  );

  return (
    <>
      <PaneAnimatedFlatList
        data={loading || error ? NO_PLANS : plans}
        keyExtractor={(item) => String(item._id || item.id || Math.random())}
        renderItem={renderItem}
        contentContainerStyle={{ paddingHorizontal: 8, paddingTop: 12, paddingBottom: TAB_BAR_PAGE_END }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          loading ? (
            <PlansLoading />
          ) : error ? (
            <ProfileTabError gutter={8} message={error} onRetry={fetchPlans} />
          ) : isOwnProfile ? (
            <ProfileEmptyState
              gutter={8}
              kind="subscribers"
              title={t("subscriptions.subscriberContent")}
              subtitle={t("subscriptions.subscriberContentSub")}
              action={DIGITAL_PURCHASES_ENABLED ? <KitButton label={t("subscriptions.createFirstPlan")} onPress={handleCreatePress} /> : undefined}
            />
          ) : (
            <ProfileEmptyState
              gutter={8}
              kind="subscribers"
              title={t("profile.noPlans")}
              subtitle={t("profile.noPlansSub")}
            />
          )
        }
        ListHeaderComponent={
          <>
            <ProfileHeaderBleed side={8} top={12}>{listHeader}</ProfileHeaderBleed>
            {isOwnProfile && !loading && !error && plans.length > 0 && DIGITAL_PURCHASES_ENABLED ? (
              <KitButton variant="quiet" icon={<Icon name="Plus" size={16} color="#FFFFFF" />} label={t("subscriptions.addNewPlan")} onPress={handleCreatePress} style={{ marginBottom: 12 }} />
            ) : null}
          </>
        }
      />

      <PlanFormSheet
        visible={showForm}
        onClose={() => setShowForm(false)}
        onSuccess={handlePlanSuccess}
        editPlan={editingPlan}
      />
    </>
  );
};

// Memoised: the tabs component re-renders while you scroll (its tab bar pins
// and unpins); that should not rebuild this tab and its list.
export default React.memo(SubscribersRoute);
