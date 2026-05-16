-- phpMyAdmin SQL Dump
-- version 5.2.3
-- https://www.phpmyadmin.net/
--
-- Host: localhost
-- Generation Time: Dec 20, 2025 at 04:54 PM
-- Server version: 12.1.2-MariaDB
-- PHP Version: 8.4.15

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Database: `voip_app`
--

-- --------------------------------------------------------

--
-- Table structure for table `contacts`
--

CREATE TABLE `contacts` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `contact_uid` varchar(12) NOT NULL,
  `contact_name` varchar(100) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `contacts`
--

INSERT INTO `contacts` (`id`, `user_id`, `contact_uid`, `contact_name`, `created_at`) VALUES
(1, 2, '2973600284', 'Chandra Sreas Gop', '2025-12-10 21:08:25'),
(2, 1, '7801893998', 'Soutrika Das', '2025-12-10 21:16:31'),
(3, 3, '2973600284', 'Chandra Sreas Gop', '2025-12-10 21:32:42');

-- --------------------------------------------------------

--
-- Stand-in structure for view `sip_aors_view`
-- (See below for the actual view)
--
CREATE TABLE `sip_aors_view` (
`id` varchar(12)
,`max_contacts` int(1)
,`default_expiration` int(4)
);

-- --------------------------------------------------------

--
-- Stand-in structure for view `sip_auths_view`
-- (See below for the actual view)
--
CREATE TABLE `sip_auths_view` (
`id` varchar(12)
,`auth_type` varchar(8)
,`password` varchar(255)
,`username` varchar(12)
);

-- --------------------------------------------------------

--
-- Stand-in structure for view `sip_endpoints_view`
-- (See below for the actual view)
--
CREATE TABLE `sip_endpoints_view` (
`id` varchar(12)
,`transport` varchar(13)
,`aors` varchar(12)
,`auth` varchar(12)
,`context` varchar(7)
,`disallow` varchar(3)
,`allow` varchar(8)
,`direct_media` varchar(3)
,`ice_support` varchar(3)
,`use_avpf` varchar(3)
,`force_rport` varchar(3)
,`rewrite_contact` varchar(3)
,`rtcp_mux` varchar(3)
,`webrtc` varchar(3)
,`media_encryption` varchar(4)
,`dtls_cert_file` varchar(31)
,`dtls_private_key` varchar(31)
,`dtls_setup` varchar(7)
,`dtls_verify` varchar(2)
);

-- --------------------------------------------------------

--
-- Table structure for table `users`
--

CREATE TABLE `users` (
  `id` int(11) NOT NULL,
  `full_name` varchar(100) NOT NULL,
  `email` varchar(100) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `sip_uid` varchar(12) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `users`
--

INSERT INTO `users` (`id`, `full_name`, `email`, `password_hash`, `sip_uid`, `created_at`) VALUES
(1, 'Chandra Sreas Gop', 'chandrasreasgop@gmail.com', '123', '2973600284', '2025-12-10 21:06:50'),
(2, 'Soutrika Das', 'soutrikadas@gmail.com', '123', '7801893998', '2025-12-10 21:07:52'),
(3, 'Sanjib Kumar Sah', 'sanjibkumarsah@gmail.com', '123', '8166859390', '2025-12-10 21:31:59');

--
-- Indexes for dumped tables
--

--
-- Indexes for table `contacts`
--
ALTER TABLE `contacts`
  ADD PRIMARY KEY (`id`),
  ADD KEY `user_id` (`user_id`);

--
-- Indexes for table `users`
--
ALTER TABLE `users`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `email` (`email`),
  ADD UNIQUE KEY `sip_uid` (`sip_uid`);

--
-- AUTO_INCREMENT for dumped tables
--

--
-- AUTO_INCREMENT for table `contacts`
--
ALTER TABLE `contacts`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=4;

--
-- AUTO_INCREMENT for table `users`
--
ALTER TABLE `users`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=4;

-- --------------------------------------------------------

--
-- Structure for view `sip_aors_view`
--
DROP TABLE IF EXISTS `sip_aors_view`;

CREATE ALGORITHM=UNDEFINED DEFINER=`root`@`localhost` SQL SECURITY DEFINER VIEW `sip_aors_view`  AS SELECT `users`.`sip_uid` AS `id`, 1 AS `max_contacts`, 3600 AS `default_expiration` FROM `users` ;

-- --------------------------------------------------------

--
-- Structure for view `sip_auths_view`
--
DROP TABLE IF EXISTS `sip_auths_view`;

CREATE ALGORITHM=UNDEFINED DEFINER=`root`@`localhost` SQL SECURITY DEFINER VIEW `sip_auths_view`  AS SELECT `users`.`sip_uid` AS `id`, 'userpass' AS `auth_type`, `users`.`password_hash` AS `password`, `users`.`sip_uid` AS `username` FROM `users` ;

-- --------------------------------------------------------

--
-- Structure for view `sip_endpoints_view`
--
DROP TABLE IF EXISTS `sip_endpoints_view`;

CREATE ALGORITHM=UNDEFINED DEFINER=`root`@`localhost` SQL SECURITY DEFINER VIEW `sip_endpoints_view`  AS SELECT `users`.`sip_uid` AS `id`, 'transport-wss' AS `transport`, `users`.`sip_uid` AS `aors`, `users`.`sip_uid` AS `auth`, 'default' AS `context`, 'all' AS `disallow`, 'ulaw,vp8' AS `allow`, 'yes' AS `direct_media`, 'yes' AS `ice_support`, 'yes' AS `use_avpf`, 'yes' AS `force_rport`, 'yes' AS `rewrite_contact`, 'yes' AS `rtcp_mux`, 'yes' AS `webrtc`, 'dtls' AS `media_encryption`, '/etc/asterisk/keys/asterisk.pem' AS `dtls_cert_file`, '/etc/asterisk/keys/asterisk.pem' AS `dtls_private_key`, 'actpass' AS `dtls_setup`, 'no' AS `dtls_verify` FROM `users` ;

--
-- Constraints for dumped tables
--

--
-- Constraints for table `contacts`
--
ALTER TABLE `contacts`
  ADD CONSTRAINT `1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
