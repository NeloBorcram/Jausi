package at.jausi.account;

import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

/** Internal persistence boundary for the account module's own revocation table only. */
@Transactional(readOnly = true)
interface BackChannelRevocationRepository extends Repository<BackChannelRevocationRow, Long> {
    @Modifying
    @Transactional
    @Query(
            value =
                    """
                    insert into backchannel_revocation
                        (issuer, client_id, session_id, subject, token_id, expiry_second, expiry_nano)
                    values (:issuer, :clientId, :sid, :subject, :jti, :expirySecond, :expiryNano)
                    on conflict (issuer, client_id, token_id) do nothing
                    """,
            nativeQuery = true)
    int record(
            @Param("issuer") String issuer,
            @Param("clientId") String clientId,
            @Param("sid") String sid,
            @Param("subject") String subject,
            @Param("jti") String jti,
            @Param("expirySecond") long expirySecond,
            @Param("expiryNano") int expiryNano);

    @Query(
            value =
                    """
                    select exists (select 1 from backchannel_revocation
                        where issuer = :issuer and client_id = :clientId and token_id = :jti
                        and session_id = :sid and subject is not distinct from cast(:subject as text)
                        and expiry_second = :expirySecond and expiry_nano = :expiryNano)
                    """,
            nativeQuery = true)
    Boolean isIdentical(
            @Param("issuer") String issuer,
            @Param("clientId") String clientId,
            @Param("sid") String sid,
            @Param("subject") String subject,
            @Param("jti") String jti,
            @Param("expirySecond") long expirySecond,
            @Param("expiryNano") int expiryNano);

    @Query(
            value =
                    """
                    select exists (select 1 from backchannel_revocation
                        where issuer = :issuer and client_id = :clientId and session_id = :sid
                        and (subject is null or subject = :subject))
                    """,
            nativeQuery = true)
    Boolean isRevoked(
            @Param("issuer") String issuer,
            @Param("clientId") String clientId,
            @Param("sid") String sid,
            @Param("subject") String subject);
}
