import { Outlet } from "react-router-dom";
import Header from "./Header";
import Footer from "./Footer";
import MobileTabBar from "./MobileTabBar";
import CartDrawer from "../ui/CartDrawer";
import DemoNotice from "./DemoNotice";

const MainLayout = () => {
  return (
    <div className="min-h-screen flex flex-col bg-background-soft">
      {/* Portfolio disclaimer */}
      <DemoNotice />
      {/* Storefront navigation */}
      <Header />
      {/* Active route */}
      <main className="flex-1">
        <Outlet />
      </main>
      {/* Footer and mobile navigation */}
      <Footer />
      <MobileTabBar />
      {/* Global cart drawer */}
      <CartDrawer />
    </div>
  );
};

export default MainLayout;
