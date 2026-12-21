import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { Animated, Dimensions, Easing } from "react-native";

const DRAWER_WIDTH = Math.min(Math.round(Dimensions.get("window").width * 0.84), 336);
const OPEN_DURATION = 210;
const CLOSE_DURATION = 160;

interface DrawerContextValue {
    mounted: boolean;
    drawerWidth: number;
    slideX: Animated.Value;
    backdropOpacity: Animated.Value;
    openDrawer: () => void;
    closeDrawer: (onClosed?: () => void) => void;
}

const DrawerContext = createContext<DrawerContextValue | null>(null);

export function DrawerProvider({ children }: { children: React.ReactNode }) {
    const [mounted, setMounted] = useState(false);
    const [slideX] = useState(() => new Animated.Value(-DRAWER_WIDTH));
    const [backdropOpacity] = useState(() => new Animated.Value(0));
    const animatingRef = useRef<Animated.CompositeAnimation | null>(null);

    const openDrawer = useCallback(() => {
        animatingRef.current?.stop();
        slideX.setValue(-DRAWER_WIDTH);
        backdropOpacity.setValue(0);
        setMounted(true);

        const anim = Animated.parallel([
            Animated.timing(slideX, {
                toValue: 0,
                duration: OPEN_DURATION,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
            }),
            Animated.timing(backdropOpacity, {
                toValue: 1,
                duration: OPEN_DURATION,
                easing: Easing.out(Easing.quad),
                useNativeDriver: true,
            }),
        ]);
        animatingRef.current = anim;
        anim.start();
    }, [backdropOpacity, slideX]);

    const closeDrawer = useCallback(
        (onClosed?: () => void) => {
            animatingRef.current?.stop();
            const anim = Animated.parallel([
                Animated.timing(slideX, {
                    toValue: -DRAWER_WIDTH,
                    duration: CLOSE_DURATION,
                    easing: Easing.in(Easing.cubic),
                    useNativeDriver: true,
                }),
                Animated.timing(backdropOpacity, {
                    toValue: 0,
                    duration: CLOSE_DURATION,
                    easing: Easing.in(Easing.quad),
                    useNativeDriver: true,
                }),
            ]);
            animatingRef.current = anim;
            anim.start(() => {
                setMounted(false);
                if (onClosed) {
                    onClosed();
                }
            });
        },
        [backdropOpacity, slideX]
    );

    const value = useMemo(
        () => ({
            mounted,
            drawerWidth: DRAWER_WIDTH,
            slideX,
            backdropOpacity,
            openDrawer,
            closeDrawer,
        }),
        [backdropOpacity, closeDrawer, mounted, openDrawer, slideX]
    );

    return <DrawerContext.Provider value={value}>{children}</DrawerContext.Provider>;
}

export function useOptionalDrawer(): DrawerContextValue | null {
    return useContext(DrawerContext);
}

export function useDrawer(): DrawerContextValue {
    const ctx = useContext(DrawerContext);
    if (!ctx) {
        throw new Error("useDrawer must be used inside DrawerProvider");
    }
    return ctx;
}
